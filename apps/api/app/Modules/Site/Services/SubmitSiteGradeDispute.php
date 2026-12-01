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
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Support\Json;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Records a Contractor Site Manager's immutable challenge without changing the graded IR. */
final readonly class SubmitSiteGradeDispute
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
    ) {}

    /**
     * @param  array{command_id:string,inspection_id:string,inspection_business_version:int,contract_id:string,original_decision_id:string,original_decision_business_version:int,reason:string,evidence_file_version_ids:list<string>}  $input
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
            $fingerprint = hash('sha256', json_encode(['actorId' => $actor->id, 'commandType' => 'site.ir.dispute', 'command' => $input], JSON_THROW_ON_ERROR));
            $inspection = $this->inspections->inspectionForUpdate($input['inspection_id']);
            if ($inspection === null || $inspection->project_id !== $contract->projectId || $inspection->contract_id !== $contract->id
                || (int) $inspection->contract_business_version !== $contract->businessVersion || (int) $inspection->business_version !== $input['inspection_business_version']) {
                return ['status' => 'inaccessible'];
            }
            if ($actor->company_id !== $contract->awardedCompanyId || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.ir.dispute',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                discipline: $inspection->discipline,
                recordState: $inspection->state,
            ))) {
                return ['status' => 'denied'];
            }

            $decision = $this->originalDecision($inspection, $input);
            $evidence = $decision === null ? null : $this->evidence($input['evidence_file_version_ids'], $inspection, $contract, $decision);
            if ($decision === null || $evidence === null) {
                return ['status' => 'source-changed'];
            }
            $prior = $this->inspections->gradeDisputeCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                if ($prior->actor_customer_account_id !== $actor->id || $prior->project_id !== $contract->projectId
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $dispute = DB::table('site_grade_disputes')->where('id', $prior->grade_dispute_id)->lockForUpdate()->first();
                $result = $this->historicalResult($prior->result);
                $sourceEvidence = array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence);
                $storedEvidence = $dispute === null ? null : json_decode($dispute->evidence_refs, true, 512, JSON_THROW_ON_ERROR);
                if ($dispute === null || $dispute->inspection_request_id !== $inspection->id || $dispute->contract_id !== $contract->id
                    || $dispute->project_id !== $contract->projectId || $dispute->original_decision_id !== $input['original_decision_id']
                    || (int) $dispute->original_decision_business_version !== $input['original_decision_business_version']
                    || $dispute->submitted_by_customer_account_id !== $actor->id || $dispute->status !== 'submitted'
                    || ! Json::sameValue($storedEvidence, $sourceEvidence) || ($result['result_id'] ?? null) !== $dispute->id
                    || ($result['record_ref']['recordId'] ?? null) !== $dispute->id) {
                    return ['status' => 'source-changed'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }

            $at = now();
            $disputeId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $recordRef = $this->ref('grade-dispute', $disputeId, 1);
            $originalDecisionRef = $this->ref('inspection-grade', $input['original_decision_id'], $input['original_decision_business_version']);
            $inspectionRef = $this->ref('inspection-request', $inspection->id, (int) $inspection->business_version);
            $result = [
                'result_id' => $disputeId,
                'event_id' => $eventId,
                'outcome' => 'committed',
                'status' => 'submitted',
                'record_ref' => $recordRef,
                'inspection_ref' => $inspectionRef,
                'original_decision_ref' => $originalDecisionRef,
            ];
            $this->inspections->createGradeDispute([
                'id' => $disputeId,
                'inspection_request_id' => $inspection->id,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'original_grade' => $decision['grade'],
                'original_decision_id' => $input['original_decision_id'],
                'original_decision_business_version' => $input['original_decision_business_version'],
                'submitted_by_customer_account_id' => $actor->id,
                'submitted_by_company_id' => $actor->company_id,
                'reason' => $input['reason'],
                'evidence_refs' => json_encode(array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence), JSON_THROW_ON_ERROR),
                'status' => 'submitted',
                'submitted_at' => $at,
                'business_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->inspections->createGradeDisputeCommand([
                'command_id' => $input['command_id'],
                'grade_dispute_id' => $disputeId,
                'project_id' => $contract->projectId,
                'actor_customer_account_id' => $actor->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => 'site.ir.dispute',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $disputeId,
                'metadata' => json_encode(['inspectionRequestId' => $inspection->id, 'originalDecisionId' => $input['original_decision_id'], 'originalGrade' => $decision['grade']], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $event = [
                'eventId' => $eventId,
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'producer' => ['name' => 'site', 'version' => '0.1.0'],
                'source' => $inspectionRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $actor->id, 'organisationId' => $actor->company_id, 'roleReference' => 'contractor-site-manager'],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $input['command_id'],
                'payload' => ['kind' => 'workflow-transition', 'transition' => 'site.ir.dispute', 'result' => $recordRef, 'recordRef' => $inspectionRef, 'originalDecisionRef' => $originalDecisionRef, 'evidenceRefs' => array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence)],
            ];
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.grade-dispute',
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
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /** @param array<string,mixed> $input
     * @return array{grade:string,drawing_id:string,drawing_business_version:int,drawing_evidence_ref:array<string,mixed>}|null
     */
    private function originalDecision(object $inspection, array $input): ?array
    {
        if ($input['original_decision_business_version'] !== 1) {
            return null;
        }
        $gradeC = $this->inspections->gradeCDecisionForInspection($inspection->id);
        if ($gradeC !== null && $gradeC->id === $input['original_decision_id'] && $gradeC->project_id === $inspection->project_id && $gradeC->contract_id === $inspection->contract_id) {
            $drawingEvidence = $this->gradeDecisionDrawingEvidence($gradeC);

            return $drawingEvidence === null ? null : ['grade' => 'C', 'drawing_id' => $gradeC->site_contractor_drawing_id, 'drawing_business_version' => (int) $gradeC->drawing_business_version, 'drawing_evidence_ref' => $drawingEvidence];
        }
        $gradeD = $this->inspections->gradeDDecisionForInspection($inspection->id);
        if ($gradeD !== null && $gradeD->id === $input['original_decision_id'] && $gradeD->project_id === $inspection->project_id && $gradeD->contract_id === $inspection->contract_id) {
            $drawingEvidence = $this->gradeDecisionDrawingEvidence($gradeD);

            return $drawingEvidence === null ? null : ['grade' => 'D', 'drawing_id' => $gradeD->site_contractor_drawing_id, 'drawing_business_version' => (int) $gradeD->drawing_business_version, 'drawing_evidence_ref' => $drawingEvidence];
        }

        return null;
    }

    /** @param list<string> $requested
     * @param  array{grade:string,drawing_id:string,drawing_business_version:int,drawing_evidence_ref:array<string,mixed>}  $decision
     * @return list<FileVersionMetadata>|null
     */
    private function evidence(array $requested, object $inspection, SiteContractSnapshot $contract, array $decision): ?array
    {
        if ($requested === [] || count($requested) !== count(array_unique($requested))) {
            return null;
        }
        $sources = [];
        $inspectionEvidence = $this->decodeEvidence($inspection->evidence_refs);
        foreach ($inspectionEvidence as $source) {
            if (is_array($source) && isset($source['fileVersionId'])) {
                $sources[$source['fileVersionId']] = $source;
            }
        }
        $versions = [];
        foreach ($requested as $fileVersionId) {
            $source = $sources[$fileVersionId] ?? null;
            $owner = is_array($source) ? ($source['owningBusinessVersion'] ?? null) : null;
            if (is_array($owner) && is_string($owner['recordType'] ?? null) && is_string($owner['recordId'] ?? null) && is_int($owner['businessVersion'] ?? null)
                && $owner['recordType'] === 'inspection-request' && $owner['recordId'] === $inspection->id) {
                $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                    $fileVersionId,
                    $contract->projectId,
                    $contract->awardedCompanyId,
                    $contract->id,
                    $owner['recordType'],
                    $owner['recordId'],
                    $owner['businessVersion'],
                );
                if ($version === null || ! hash_equals($this->canonicalJson($source), $this->canonicalJson($version->evidenceRef))) {
                    return null;
                }
                $versions[] = $version;

                continue;
            }
            if ($fileVersionId !== ($decision['drawing_evidence_ref']['fileVersionId'] ?? null)) {
                return null;
            }
            $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $fileVersionId,
                $contract->projectId,
                $contract->awardedCompanyId,
                $contract->id,
                'shop-drawing',
                $decision['drawing_id'],
                $decision['drawing_business_version'],
            );
            if ($version === null || ! hash_equals($this->canonicalJson($decision['drawing_evidence_ref']), $this->canonicalJson($version->evidenceRef))) {
                return null;
            }
            $versions[] = $version;
        }

        return $versions;
    }

    /** @return array<string,mixed>|null */
    private function gradeDecisionDrawingEvidence(object $decision): ?array
    {
        $message = $this->inspections->gradeDecisionOutboxMessage($decision->id);
        $event = $message === null ? null : $this->decodeEvidence($message->payload);
        $evidence = $event['payload']['evidenceRefs'] ?? null;
        if (! is_array($evidence)) {
            return null;
        }
        foreach ($evidence as $candidate) {
            $owner = is_array($candidate) ? ($candidate['owningBusinessVersion'] ?? null) : null;
            if (is_array($owner) && ($owner['recordType'] ?? null) === 'shop-drawing' && ($owner['recordId'] ?? null) === $decision->site_contractor_drawing_id
                && ($owner['businessVersion'] ?? null) === (int) $decision->drawing_business_version) {
                return $candidate;
            }
        }

        return null;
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
            throw new RuntimeException('Invalid persisted Site grade dispute command result.');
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
