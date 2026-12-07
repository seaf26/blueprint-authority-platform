<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\DTOs\SiteContractorDrawingSnapshot;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Creates a Site-owned Contractor drawing pinned to one current approved Design revision. */
final readonly class SubmitSiteContractorDrawing
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteContractorDrawingRepository $drawings,
        private SiteContractorDrawingReviewQueueProjectionCache $reviewQueueProjections,
    ) {}

    /**
     * @param  array{command_id:string,target_id:string,target_business_version:int,contract_id:string,design_revision_id:string,design_revision_business_version:int,file_version_id:string,discipline:string,drawing_number:string,title:string,parent_review_id:?string,parent_review_business_version:?int}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function execute(User $user, array $input): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $account, $input): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }

            $fingerprint = $this->fingerprint($account->id, $input);
            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($account->company_id !== $contract->awardedCompanyId
                || ! $this->authorized($account->id, $contract, $input['discipline'])) {
                return ['status' => 'denied'];
            }
            if (! $this->siteIsAvailable($contract)
                || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
                return ['status' => 'contract-or-handover-changed'];
            }
            $existingDrawing = $this->drawings->drawingForUpdate($input['target_id']);
            $prior = $this->drawings->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                $replay = $this->replay($prior, $fingerprint, $account->id, 'site.drawing.submit');
                if ($replay['status'] !== 'replayed') {
                    return $replay;
                }
                if ($existingDrawing === null || ! $this->submittedDrawingMatches($existingDrawing, $contract, $account->id, $input)) {
                    return ['status' => 'retry-conflict'];
                }

                return $replay;
            }
            if ($existingDrawing !== null) {
                return ['status' => 'target-exists'];
            }

            $design = $this->designRevisions->findCurrentApprovedByRevision(
                $contract->projectId,
                $input['design_revision_id'],
                $input['design_revision_business_version'],
            );
            $evidence = $this->contractorEvidence($input['file_version_id'], $contract, $account->id, $input);
            if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $input['discipline']) || $evidence === null) {
                return ['status' => 'selected-source-changed'];
            }
            $series = $this->seriesForSubmission($input, $contract);
            if ($series === null) {
                return ['status' => 'target-series-changed'];
            }

            $at = now();
            $eventId = (string) Str::uuid();
            $recordRef = $this->recordRef($input['target_id'], $input['target_business_version']);
            $result = [
                'result_id' => $input['target_id'],
                'event_id' => $eventId,
                'outcome' => 'committed',
                'warnings' => [],
                'record_ref' => $recordRef,
            ];
            $this->drawings->createDrawing([
                'id' => $input['target_id'],
                'series_id' => $series['id'],
                'series_revision' => $series['revision'],
                'parent_review_id' => $series['parentReviewId'],
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'contractor_company_id' => $account->company_id,
                'design_drawing_id' => $design->drawingId,
                'design_revision_id' => $design->revisionId,
                'design_revision_business_version' => $design->businessVersion,
                'design_file_version_id' => $design->fileVersionId,
                'file_version_id' => $evidence->id,
                'evidence_ref' => json_encode($evidence->evidenceRef, JSON_THROW_ON_ERROR),
                'discipline' => $input['discipline'],
                'drawing_number' => $input['drawing_number'],
                'title' => $input['title'],
                'status' => 'submitted',
                'submitted_by_customer_account_id' => $account->id,
                'reviewed_by_customer_account_id' => null,
                'review_reason' => null,
                'submitted_at' => $at,
                'reviewed_at' => null,
                'business_version' => $input['target_business_version'],
                'record_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->drawings->createCommand([
                'command_id' => $input['command_id'],
                'drawing_id' => $input['target_id'],
                'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id,
                'command_type' => 'site.drawing.submit',
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->appendTransition($eventId, 'site.drawing.submit', $recordRef, $contract, $account->id, $account->company_id, 'contractor-site-engineer', $input['command_id'], $evidence->evidenceRef, [
                'contractId' => $contract->id,
                'designRevisionId' => $design->revisionId,
                'fileVersionId' => $evidence->id,
            ], $at);
            DB::afterCommit(fn () => $this->reviewQueueProjections->invalidateContract($contract->id));

            return ['status' => 'submitted', 'result' => $result];
        }, 3);
    }

    private function siteIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param array<string,mixed> $input */
    private function submittedDrawingMatches(SiteContractorDrawingSnapshot $drawing, SiteContractSnapshot $contract, string $accountId, array $input): bool
    {
        return $drawing->id === $input['target_id']
            && $drawing->projectId === $contract->projectId
            && $drawing->contractId === $contract->id
            && $drawing->contractBusinessVersion === $contract->businessVersion
            && $drawing->contractorCompanyId === $contract->awardedCompanyId
            && $drawing->submittedByCustomerAccountId === $accountId
            && $drawing->designRevisionId === $input['design_revision_id']
            && $drawing->designRevisionBusinessVersion === $input['design_revision_business_version']
            && $drawing->fileVersionId === $input['file_version_id']
            && $drawing->discipline === $input['discipline']
            && $drawing->drawingNumber === $input['drawing_number']
            && $drawing->title === $input['title']
            && $drawing->parentReviewId === $input['parent_review_id']
            && $drawing->businessVersion === $input['target_business_version'];
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.drawing.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::SUBMIT_ROLES,
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'draft',
        ));
    }

    /** @param array<string,mixed> $input
     * @return array{id:string,revision:int,parentReviewId:?string}|null
     */
    private function seriesForSubmission(array $input, SiteContractSnapshot $contract): ?array
    {
        $parentReviewId = $input['parent_review_id'] ?? null;
        if ($parentReviewId === null) {
            return $this->drawings->seriesDrawingForUpdate($contract->id, $input['discipline'], $input['drawing_number']) === null
                ? ['id' => (string) Str::uuid(), 'revision' => 1, 'parentReviewId' => null]
                : null;
        }

        $review = $this->drawings->reviewForUpdate($parentReviewId);
        if ($review === null || (int) $review->business_version !== ($input['parent_review_business_version'] ?? null)
            || ! in_array($review->decision, ['rejected', 'revise-and-resubmit'], true)
            || $review->project_id !== $contract->projectId || $review->contract_id !== $contract->id
            || (int) $review->contract_business_version !== $contract->businessVersion
            || $this->drawings->revisionForParentReviewForUpdate($parentReviewId) !== null) {
            return null;
        }
        $parent = $this->drawings->drawingForUpdate($review->drawing_id);
        if ($parent === null || $parent->status !== $review->decision || $parent->discipline !== $input['discipline']
            || $parent->drawingNumber !== $input['drawing_number']
            || $this->drawings->seriesDrawingForUpdate($contract->id, $input['discipline'], $input['drawing_number']) === null) {
            return null;
        }

        return ['id' => $review->series_id, 'revision' => (int) $review->series_revision + 1, 'parentReviewId' => $parentReviewId];
    }

    /** @param array<string,mixed> $input */
    private function contractorEvidence(string $fileVersionId, SiteContractSnapshot $contract, string $accountId, array $input): ?FileVersionMetadata
    {
        $version = $this->fileVersions->findOriginalVersionForOwner(
            $fileVersionId,
            $contract->projectId,
            $contract->awardedCompanyId,
            'shop-drawing',
            $input['target_id'],
            $input['target_business_version'],
            $contract->id,
        );
        if ($version === null || $version->uploaderActorId !== $accountId) {
            return null;
        }

        $scope = $version->evidenceRef['scope'] ?? null;
        $owner = $version->evidenceRef['owningBusinessVersion'] ?? null;

        return is_array($scope) && is_array($owner)
            && ($scope['projectId'] ?? null) === $contract->projectId
            && ($scope['companyId'] ?? null) === $contract->awardedCompanyId
            && ($scope['contractId'] ?? null) === $contract->id
            && ($owner['recordType'] ?? null) === 'shop-drawing'
            && ($owner['recordId'] ?? null) === $input['target_id']
            && (int) ($owner['businessVersion'] ?? 0) === $input['target_business_version']
            ? $version
            : null;
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(string $accountId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $accountId, 'commandType' => 'site.drawing.submit', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    private function replay(object $prior, string $fingerprint, string $accountId, string $commandType): array
    {
        if ($prior->actor_customer_account_id !== $accountId || $prior->command_type !== $commandType
            || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
            return ['status' => 'retry-conflict'];
        }
        $result = json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($result)) {
            return ['status' => 'retry-conflict'];
        }
        $result['outcome'] = 'historical-result';

        return ['status' => 'replayed', 'result' => $result];
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $recordRef
     * @param  array<string,mixed>  $evidenceRef
     * @param  array<string,mixed>  $metadata
     */
    private function appendTransition(string $eventId, string $transition, array $recordRef, SiteContractSnapshot $contract, string $accountId, string $companyId, string $role, string $commandId, array $evidenceRef, array $metadata, mixed $at): void
    {
        $this->drawings->appendAudit([
            'id' => (string) Str::uuid(), 'action' => $transition, 'actor_customer_account_id' => $accountId,
            'company_id' => $companyId, 'project_id' => $contract->projectId, 'record_id' => $recordRef['recordId'],
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
        ]);
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'site', 'version' => '0.1.0'], 'source' => $recordRef,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
            'occurredAt' => $at->toISOString(), 'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $accountId, 'organisationId' => $companyId, 'roleReference' => $role],
            'correlationId' => (string) Str::uuid(), 'causationId' => $commandId,
            'payload' => ['kind' => 'workflow-transition', 'transition' => $transition, 'result' => $recordRef, 'evidenceRefs' => [$evidenceRef]],
        ];
        $this->drawings->appendOutboxMessage([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'workflow.transition.committed', 'schema_version' => 2,
            'aggregate_type' => 'site.contractor-drawing', 'aggregate_id' => $recordRef['recordId'], 'scope_company_id' => $companyId,
            'scope_project_id' => $contract->projectId, 'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function recordRef(string $id, int $businessVersion): array
    {
        return ['recordType' => 'shop-drawing', 'recordId' => $id, 'businessVersion' => $businessVersion];
    }
}
