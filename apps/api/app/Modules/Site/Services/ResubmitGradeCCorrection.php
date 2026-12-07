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
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

/** Resubmits the one Grade C-created follow-up without altering its predecessor or decision. */
final readonly class ResubmitGradeCCorrection
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
    ) {}

    /**
     * @param  array{command_id:string,inspection_id:string,inspection_business_version:int,contract_id:string,evidence_file_version_ids:list<string>}  $input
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

            return $this->executeTransaction($currentAccount, $input);
        }, 3);
    }

    /**
     * @param  array{command_id:string,inspection_id:string,inspection_business_version:int,contract_id:string,evidence_file_version_ids:list<string>}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function executeTransaction(CustomerAccount $account, array $input): array
    {
        $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }

        $inspection = $this->inspections->inspectionForUpdate($input['inspection_id']);
        if ($inspection === null || $inspection->contract_id !== $contract->id || $inspection->project_id !== $contract->projectId
            || (int) $inspection->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }
        $decision = $this->inspections->gradeCDecisionForCorrection($inspection->id);
        if ($inspection->predecessor_inspection_request_id === null || $decision === null
            || $decision->correction_inspection_request_id !== $inspection->id) {
            return ['status' => 'source-changed'];
        }
        $predecessor = $this->inspections->inspectionForUpdate($inspection->predecessor_inspection_request_id);
        if ($predecessor === null || $predecessor->state !== 'correction-required'
            || $predecessor->id !== $decision->inspection_request_id
            || $predecessor->project_id !== $contract->projectId || $predecessor->contract_id !== $contract->id
            || (int) $predecessor->contract_business_version !== $contract->businessVersion
            || (int) $decision->contract_business_version !== $contract->businessVersion
            || $decision->contract_id !== $contract->id || $decision->project_id !== $contract->projectId
            || $decision->site_contractor_drawing_id !== $predecessor->site_contractor_drawing_id
            || (int) $decision->drawing_business_version !== (int) $predecessor->drawing_business_version
            || $inspection->project_id !== $predecessor->project_id || $inspection->contract_id !== $predecessor->contract_id
            || (int) $inspection->contract_business_version !== (int) $predecessor->contract_business_version
            || $inspection->handover_id !== $predecessor->handover_id
            || $inspection->handover_revision_id !== $predecessor->handover_revision_id
            || (int) $inspection->handover_business_version !== (int) $predecessor->handover_business_version
            || $inspection->contract_work_item_id !== $predecessor->contract_work_item_id
            || $inspection->site_contractor_drawing_id !== $predecessor->site_contractor_drawing_id
            || (int) $inspection->drawing_business_version !== (int) $predecessor->drawing_business_version
            || $inspection->grade_d_ncr_id !== $predecessor->grade_d_ncr_id
            || $inspection->location_grid !== $predecessor->location_grid || $inspection->activity !== $predecessor->activity
            || $inspection->discipline !== $predecessor->discipline || $inspection->inspection_type !== $predecessor->inspection_type
            || $inspection->submitted_by_customer_account_id !== $predecessor->submitted_by_customer_account_id
            || (int) $decision->business_version < 1) {
            return ['status' => 'source-changed'];
        }
        if (! $this->siteIsAvailable($contract) || $account->company_id !== $contract->awardedCompanyId
            || ! $this->authorized($account->id, $contract, $inspection->discipline)) {
            return ['status' => 'denied'];
        }
        if (! SiteGradeDisputeReleaseGate::allows($inspection)) {
            return ['status' => 'release-required'];
        }

        $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
        $workItem = $this->contracts->workItemForSite($contract->id, $inspection->contract_work_item_id, $contract->businessVersion);
        $drawing = $this->inspections->contractorDrawing($inspection->site_contractor_drawing_id);
        if (! $this->sourcesAreCurrent($inspection, $contract, $handover, $workItem, $drawing)) {
            return ['status' => 'source-changed'];
        }

        $fingerprint = $this->fingerprint($account->id, $input);
        $prior = $this->inspections->correctionResubmissionCommandForUpdate($input['command_id']);
        if ($prior !== null) {
            if ($prior->actor_customer_account_id !== $account->id || $prior->inspection_request_id !== $inspection->id
                || ! hash_equals($prior->command_fingerprint, $fingerprint)) {
                return ['status' => 'retry-conflict'];
            }
            $result = $this->historicalResult($prior->result);
            $savedEvidence = $this->inspections->correctionEvidenceForInspection($inspection->id, (int) $inspection->business_version);
            $savedEvidenceIds = array_column($savedEvidence, 'file_version_id');
            $requestedEvidenceIds = $input['evidence_file_version_ids'];
            sort($savedEvidenceIds);
            sort($requestedEvidenceIds);
            if ($inspection->state !== 'submitted' || (int) $inspection->business_version !== $input['inspection_business_version'] + 1
                || ! $this->sourcesAreCurrent($inspection, $contract, $handover, $workItem, $drawing)
                || $savedEvidenceIds !== $requestedEvidenceIds
                || ($result['record_ref']['recordId'] ?? null) !== $inspection->id
                || ($result['record_ref']['businessVersion'] ?? null) !== (int) $inspection->business_version) {
                return ['status' => 'source-changed'];
            }

            return ['status' => 'replayed', 'result' => $result];
        }
        if ($inspection->state !== 'correction-required' || (int) $inspection->business_version !== $input['inspection_business_version']) {
            return ['status' => 'source-changed'];
        }

        $nextBusinessVersion = ((int) $inspection->business_version) + 1;
        $evidence = $this->evidence($input['evidence_file_version_ids'], $contract, $account->id, $account->company_id, $inspection->id, $nextBusinessVersion);
        if ($evidence === null) {
            return ['status' => 'source-changed'];
        }

        $at = now();
        $eventId = (string) Str::uuid();
        $recordRef = $this->ref('inspection-request', $inspection->id, $nextBusinessVersion);
        $result = [
            'result_id' => $inspection->id,
            'event_id' => $eventId,
            'outcome' => 'committed',
            'warnings' => [],
            'record_ref' => $recordRef,
        ];
        foreach ($evidence as $version) {
            $this->inspections->createCorrectionEvidence([
                'id' => (string) Str::uuid(),
                'inspection_request_id' => $inspection->id,
                'business_version' => $nextBusinessVersion,
                'file_version_id' => $version->id,
                'evidence_ref' => json_encode($version->evidenceRef, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
        }
        if (! $this->inspections->markCorrectionResubmitted($inspection, $at)) {
            throw new RuntimeException('The Grade C correction follow-up changed while it was being resubmitted.');
        }
        $this->inspections->createCorrectionResubmissionCommand([
            'command_id' => $input['command_id'],
            'inspection_request_id' => $inspection->id,
            'project_id' => $contract->projectId,
            'actor_customer_account_id' => $account->id,
            'command_fingerprint' => $fingerprint,
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
        $this->inspections->appendAudit([
            'id' => (string) Str::uuid(),
            'action' => 'site.ir.correction-resubmit',
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $contract->projectId,
            'record_id' => $inspection->id,
            'metadata' => json_encode(['gradeCDecisionId' => $decision->id, 'predecessorInspectionRequestId' => $inspection->predecessor_inspection_request_id], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'site', 'version' => '0.1.0'],
            'source' => $recordRef,
            'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'contractor-site-engineer'],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $input['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'site.ir.correction-resubmit',
                'result' => $recordRef,
                'evidenceRefs' => array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence),
            ],
        ];
        $this->inspections->appendOutboxMessage([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => 'workflow.transition.committed',
            'schema_version' => 2,
            'aggregate_type' => 'site.inspection-request',
            'aggregate_id' => $inspection->id,
            'scope_company_id' => $account->company_id,
            'scope_project_id' => $contract->projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return ['status' => 'resubmitted', 'result' => $result];
    }

    private function siteIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.ir.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::SUBMIT_ROLES,
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'correction-required',
        ));
    }

    /**
     * @param  list<string>  $ids
     * @return list<FileVersionMetadata>|null
     */
    private function evidence(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, string $inspectionId, int $businessVersion): ?array
    {
        $versions = [];
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForOwner($id, $contract->projectId, $companyId, 'inspection-request', $inspectionId, $businessVersion, $contract->id);
            $scope = $version?->evidenceRef['scope'] ?? null;
            $owner = $version?->evidenceRef['owningBusinessVersion'] ?? null;
            if ($version === null || $version->uploaderActorId !== $accountId || ! is_array($scope) || ! is_array($owner)
                || ($scope['projectId'] ?? null) !== $contract->projectId || ($scope['companyId'] ?? null) !== $companyId || ($scope['contractId'] ?? null) !== $contract->id
                || ($owner['recordType'] ?? null) !== 'inspection-request' || ($owner['recordId'] ?? null) !== $inspectionId || (int) ($owner['businessVersion'] ?? 0) !== $businessVersion) {
                return null;
            }
            $versions[] = $version;
        }

        return count($versions) === count($ids) && count($versions) === count(array_unique($ids)) ? $versions : null;
    }

    /** @phpstan-impure */
    private function sourcesAreCurrent(object $inspection, SiteContractSnapshot $contract, ?object $handover, ?object $workItem, ?object $drawing): bool
    {
        if ($handover === null || $workItem === null || (int) $inspection->contract_business_version !== $contract->businessVersion
            || $handover->handoverId !== $inspection->handover_id || $handover->revisionId !== $inspection->handover_revision_id
            || $handover->businessVersion !== (int) $inspection->handover_business_version || ! SiteDisciplineMap::covers($workItem->discipline, $inspection->discipline)
            || $workItem->contractBusinessVersion !== $contract->businessVersion || $workItem->sourceFileVersionId !== $contract->termsFileVersionId) {
            return false;
        }
        if ($drawing === null || $drawing->id !== $inspection->site_contractor_drawing_id || $drawing->contract_id !== $contract->id
            || $drawing->project_id !== $contract->projectId || $drawing->status !== 'approved-for-field' || $drawing->discipline !== $inspection->discipline
            || (int) $drawing->business_version !== (int) $inspection->drawing_business_version || (int) $drawing->contract_business_version !== $contract->businessVersion
            || ! $this->drawingEvidenceIsExact($drawing, $contract)) {
            return false;
        }

        $design = $this->designRevisions->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id);

        return $design !== null && SiteDisciplineMap::covers($design->discipline, $drawing->discipline);
    }

    private function drawingEvidenceIsExact(object $drawing, SiteContractSnapshot $contract): bool
    {
        $evidence = $this->decodeEvidence($drawing->evidence_ref);
        $owner = $evidence['owningBusinessVersion'] ?? null;
        if (! is_array($owner) || ! isset($owner['businessVersion']) || ! is_int($owner['businessVersion'])) {
            return false;
        }
        $version = $this->fileVersions->findOriginalVersionForOwner($drawing->file_version_id, $contract->projectId, $contract->awardedCompanyId, 'shop-drawing', $drawing->id, $owner['businessVersion'], $contract->id);

        return $version !== null && $version->uploaderCompanyId === $contract->awardedCompanyId
            && hash_equals(hash('sha256', json_encode($this->sortKeys($evidence), JSON_THROW_ON_ERROR)), hash('sha256', json_encode($this->sortKeys($version->evidenceRef), JSON_THROW_ON_ERROR)));
    }

    /** @return array<string,mixed> */
    private function decodeEvidence(mixed $value): array
    {
        $value = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;

        return is_array($value) ? $value : [];
    }

    /** @param array<mixed> $value
     * @return array<mixed> */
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

    /** @param array<string,mixed> $input */
    private function fingerprint(string $actorId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $actorId, 'commandType' => 'site.ir.correction-resubmit', 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function historicalResult(string $result): array
    {
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            throw new RuntimeException('Invalid persisted correction resubmission result.');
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
