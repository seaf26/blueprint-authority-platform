<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Records an immutable Contractor challenge to one exact negative shop-drawing review. */
final readonly class SubmitSiteContractorDrawingDispute
{
    private const ROLES = ['contractor-site-engineer', 'contractor-site-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteContractorDrawingRepository $drawings,
    ) {}

    /**
     * @param  array{command_id:string,contract_id:string,review_id:string,review_business_version:int,reason:string,evidence_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if (! $this->siteIsAvailable($contract)) {
                return ['status' => 'inaccessible'];
            }

            $review = $this->drawings->reviewForUpdate($input['review_id']);
            $drawing = $review === null ? null : $this->drawings->drawingForUpdate($review->drawing_id);
            if ($review === null || $drawing === null || ! in_array($review->decision, ['rejected', 'revise-and-resubmit'], true)
                || (int) $review->business_version !== $input['review_business_version']
                || $review->project_id !== $contract->projectId || $review->contract_id !== $contract->id
                || (int) $review->contract_business_version !== $contract->businessVersion
                || $drawing->projectId !== $contract->projectId || $drawing->contractId !== $contract->id
                || $drawing->contractBusinessVersion !== $contract->businessVersion
                || $drawing->contractorCompanyId !== $contract->awardedCompanyId
                || $drawing->seriesId !== $review->series_id || $drawing->seriesRevision !== (int) $review->series_revision
                || $drawing->status !== $review->decision || $drawing->businessVersion !== (int) $review->submitted_business_version + 1) {
                return ['status' => 'source-changed'];
            }

            if ($actor->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.drawing.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                discipline: $drawing->discipline,
                recordState: 'draft',
            ))) {
                return ['status' => 'denied'];
            }

            $evidence = $this->evidence($input['evidence_file_version_ids'], $drawing->seriesId, $contract);
            if ($evidence === null) {
                return ['status' => 'source-changed'];
            }
            $reason = trim($input['reason']);
            $fingerprint = hash('sha256', json_encode([
                'actorId' => $actor->id,
                'commandType' => 'site.drawing.dispute',
                'command' => [...$input, 'reason' => $reason],
            ], JSON_THROW_ON_ERROR));

            $prior = $this->drawings->disputeCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $actor->id || $prior->project_id !== $contract->projectId
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $dispute = DB::table('site_contractor_drawing_disputes')->where('id', $prior->dispute_id)->lockForUpdate()->first();
                $result = $this->historicalResult($prior->result);
                $storedEvidence = $dispute === null ? null : json_decode($dispute->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                $sourceEvidence = array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence);
                if ($dispute === null || $dispute->review_id !== $review->id || $dispute->drawing_id !== $drawing->id
                    || $dispute->contract_id !== $contract->id || $dispute->project_id !== $contract->projectId
                    || (int) $dispute->contract_business_version !== $contract->businessVersion
                    || (int) $dispute->review_business_version !== (int) $review->business_version
                    || $dispute->submitted_by_customer_account_id !== $actor->id || $dispute->status !== 'submitted'
                    || ! Json::sameValue($storedEvidence, $sourceEvidence) || ($result['result_id'] ?? null) !== $dispute->id) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }

            if ($this->drawings->disputeForReviewForUpdate($review->id) !== null) {
                return ['status' => 'already-disputed'];
            }

            $at = now();
            $disputeId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $disputeRef = $this->ref('site-contractor-drawing-dispute', $disputeId, 1);
            $reviewRef = $this->ref('site-contractor-drawing-review', $review->id, (int) $review->business_version);
            $drawingRef = $this->ref('shop-drawing', $drawing->id, (int) $review->submitted_business_version);
            $result = [
                'result_id' => $disputeId,
                'event_id' => $eventId,
                'outcome' => 'committed',
                'status' => 'submitted',
                'submitted_at' => $at->toISOString(),
                'record_ref' => $disputeRef,
                'drawing_ref' => $drawingRef,
                'review_ref' => $reviewRef,
            ];

            $this->drawings->createDispute([
                'id' => $disputeId,
                'review_id' => $review->id,
                'drawing_id' => $drawing->id,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'review_business_version' => (int) $review->business_version,
                'submitted_by_customer_account_id' => $actor->id,
                'submitted_by_company_id' => $actor->company_id,
                'reason' => $reason,
                'evidence_refs' => json_encode(array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence), JSON_THROW_ON_ERROR),
                'status' => 'submitted',
                'submitted_at' => $at,
                'business_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->drawings->createDisputeCommand([
                'command_id' => $input['command_id'],
                'dispute_id' => $disputeId,
                'project_id' => $contract->projectId,
                'actor_customer_account_id' => $actor->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->drawings->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => 'site.drawing.dispute',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $disputeId,
                'metadata' => json_encode(['drawingId' => $drawing->id, 'reviewId' => $review->id, 'evidenceCount' => count($evidence)], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $roleReference = $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.drawing.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                ['contractor-site-manager'],
                phase: 'Execution',
                discipline: $drawing->discipline,
                recordState: 'draft',
            )) ? 'contractor-site-manager' : 'contractor-site-engineer';
            $event = [
                'eventId' => $eventId,
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'],
                'source' => $reviewRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => $roleReference],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.drawing.dispute', 'result' => $disputeRef, 'drawingRef' => $drawingRef, 'reviewRef' => $reviewRef, 'evidenceRefs' => array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence)],
            ];
            $this->drawings->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.contractor-drawing-dispute',
                'aggregate_id' => $disputeId,
                'scope_company_id' => $actor->company_id,
                'scope_project_id' => $contract->projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            return ['status' => 'submitted', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    /** @param list<string> $requested
     * @return list<FileVersionMetadata>|null
     */
    private function evidence(array $requested, string $seriesId, SiteContractSnapshot $contract): ?array
    {
        if ($requested === [] || count($requested) !== count(array_unique($requested))) {
            return null;
        }
        $sources = [];
        foreach ($this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $contract->awardedCompanyId) as $source) {
            if ((string) $source->series_id === $seriesId) {
                $sources[(string) $source->file_version_id] = $source;
            }
        }

        $versions = [];
        foreach ($requested as $fileVersionId) {
            $source = $sources[$fileVersionId] ?? null;
            if ($source === null) {
                return null;
            }
            $evidenceRef = $this->decodeEvidence($source->evidence_ref);
            $owner = $evidenceRef['owningBusinessVersion'] ?? null;
            if (! is_array($owner) || ($owner['recordType'] ?? null) !== 'shop-drawing' || ($owner['recordId'] ?? null) !== $source->drawing_id
                || ($owner['businessVersion'] ?? null) !== (int) $source->drawing_business_version) {
                return null;
            }
            $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $fileVersionId,
                $contract->projectId,
                $contract->awardedCompanyId,
                $contract->id,
                'shop-drawing',
                (string) $source->drawing_id,
                (int) $source->drawing_business_version,
            );
            if ($version === null || ! hash_equals($this->canonicalJson($evidenceRef), $this->canonicalJson($version->evidenceRef))) {
                return null;
            }
            $versions[] = $version;
        }

        return $versions;
    }

    /** @return array<array-key,mixed> */
    private function decodeEvidence(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($value) ? $value : [];
    }

    /** @param array<array-key,mixed> $value */
    private function canonicalJson(array $value): string
    {
        return json_encode($this->sortKeys($value), JSON_THROW_ON_ERROR);
    }

    /** @param array<array-key,mixed> $value
     * @return array<array-key,mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$item) {
            if (is_array($item)) {
                $item = $this->sortKeys($item);
            }
        }
        unset($item);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted Site Contractor drawing dispute command result.');
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
