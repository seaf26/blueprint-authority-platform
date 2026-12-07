<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractInspectionSlaReader;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Events\SiteCommittedEventEnvelope;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Creates a submitted Site IR only after resolving every source from its owning module. */
final readonly class SubmitSiteInspection
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    /** @var list<string> */
    private const CLAIM_ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractInspectionSlaReader $inspectionSla,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private SiteGradeDNcrRepository $gradeDNcrs,
        private SiteRfiRepository $rfis,
        private ScopedAccessGrantRepository $grants,
        private RecordSiteNotification $notifications,
    ) {}

    /**
     * @param  array{command_id:string,target_id:string,target_business_version:int,contract_id:string,evidence_file_version_ids:list<string>,work_item_id:string,location_grid:string,activity:string,discipline:string,inspection_type:string,inspection_window_start_date:?string,inspection_window_end_date:?string,drawing_id:string,drawing_business_version:int,ncr_id:?string,ncr_business_version:?int,rfi_answer_id:?string,rfi_answer_business_version:?int,rfi_reinspection_follow_up:bool}  $input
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
            $account = $currentAccount;

            $contract = $this->contracts->contractForSiteForUpdate($input['contract_id']);
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->siteIsAvailable($contract)) {
                return ['status' => 'source-changed'];
            }
            if ($account->company_id !== $contract->awardedCompanyId
                || ! $this->authorized($account->id, $contract, $input['discipline'])) {
                return ['status' => 'denied'];
            }
            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ($handover === null) {
                return ['status' => 'source-changed'];
            }

            $workItem = $this->contracts->workItemForSite($contract->id, $input['work_item_id'], $contract->businessVersion)
                ?? $this->contracts->workItemForSiteSourceLocator($contract->id, $input['work_item_id'], $contract->businessVersion);
            $evidence = $this->submissionEvidence($input['evidence_file_version_ids'], $contract, $account->id, $account->company_id, $input);
            $fingerprint = $this->fingerprint($account->id, $input);
            $prior = $this->inspections->submissionCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                $inspection = $this->inspections->inspectionForUpdate($input['target_id']);
                if ($prior->inspection_request_id !== $input['target_id']
                    || $prior->project_id !== $contract->projectId
                    || $prior->actor_customer_account_id !== $account->id
                    || ! hash_equals($prior->command_fingerprint, $fingerprint)
                    || $workItem === null
                    || $evidence === null
                    || ! $this->submittedInspectionMatches($inspection, $contract, $account->id, $workItem, $evidence, $input)) {
                    return ['status' => 'retry-conflict'];
                }

                $result = $this->decodeResult($prior->result);
                if (($result['result_id'] ?? null) !== $input['target_id']
                    || ($result['record_ref']['recordType'] ?? null) !== 'inspection-request'
                    || ($result['record_ref']['recordId'] ?? null) !== $input['target_id']
                    || ($result['record_ref']['businessVersion'] ?? null) !== $input['target_business_version']
                    || ! is_numeric($result['inspection_number'] ?? null)
                    || (int) $result['inspection_number'] !== (int) $inspection->inspection_number) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', 'result' => $result];
            }
            if ($this->inspections->inspectionExists($input['target_id'])) {
                return ['status' => 'target-exists'];
            }

            $drawing = $this->inspections->contractorDrawing($input['drawing_id']);
            $gradeDNcr = $input['ncr_id'] === null ? null : $this->gradeDNcrs->ncrForUpdate($input['ncr_id']);
            if ($workItem === null
                || $workItem->projectId !== $contract->projectId
                || ! SiteDisciplineMap::covers($workItem->discipline, $input['discipline'])
                || $workItem->contractBusinessVersion !== $contract->businessVersion
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId
                || ! $this->approvedCurrentDesignSourceIsExact($contract, $drawing, $input)
                || ! $this->contractorDrawingEvidenceIsExact($contract, $drawing)
                || ! $this->gradeDNcrLinkIsCurrent($gradeDNcr, $contract, $workItem, $input)
                || ! $this->rfiAnswerLinkIsCurrent($account->id, $contract, $input)
                || $evidence === null) {
                return ['status' => 'source-changed'];
            }

            // contractForSiteForUpdate() serializes submissions within this exact Contract.
            $inspectionNumber = $this->inspections->nextInspectionNumberForContract($contract->id);
            $at = now();
            $slaTerms = $this->inspectionSla->siteInspectionSlaTermsForSite($contract->id, $contract->businessVersion);
            $inspectionClass = $workItem->inspectionClass;
            $dueAt = $slaTerms?->dueAtFor($inspectionClass, $at);
            $eventId = (string) Str::uuid();
            $recordRef = $this->recordRef($input['target_id'], $input['target_business_version']);
            $result = [
                'result_id' => $input['target_id'],
                'event_id' => $eventId,
                'outcome' => 'committed',
                'warnings' => [],
                'record_ref' => $recordRef,
                'inspection_number' => $inspectionNumber,
            ];
            if ($gradeDNcr !== null) {
                $result['linked_ncr_ref'] = ['recordType' => 'ncr', 'recordId' => $gradeDNcr->id, 'businessVersion' => (int) $gradeDNcr->business_version];
            }
            if ($input['rfi_answer_id'] !== null) {
                $result['linked_rfi_answer_ref'] = ['recordType' => 'site-rfi-answer', 'recordId' => $input['rfi_answer_id'], 'businessVersion' => $input['rfi_answer_business_version']];
            }
            $this->inspections->createInspection([
                'id' => $input['target_id'],
                'inspection_number' => $inspectionNumber,
                'predecessor_inspection_request_id' => $gradeDNcr?->inspection_request_id,
                'grade_d_ncr_id' => $gradeDNcr?->id,
                'project_id' => $contract->projectId,
                'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion,
                'handover_id' => $handover->handoverId,
                'handover_revision_id' => $handover->revisionId,
                'handover_business_version' => $handover->businessVersion,
                'contract_work_item_id' => $workItem->id,
                'site_contractor_drawing_id' => $drawing->id,
                'linked_rfi_answer_id' => $input['rfi_answer_id'],
                'linked_rfi_answer_business_version' => $input['rfi_answer_business_version'],
                'evidence_refs' => json_encode(array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence), JSON_THROW_ON_ERROR),
                'drawing_business_version' => $input['drawing_business_version'],
                'location_grid' => $input['location_grid'],
                'inspection_window_start_date' => $input['inspection_window_start_date'],
                'inspection_window_end_date' => $input['inspection_window_end_date'],
                'activity' => $input['activity'],
                'discipline' => $input['discipline'],
                'inspection_type' => $inspectionClass ?? $input['inspection_type'],
                'state' => 'submitted',
                'submitted_by_customer_account_id' => $account->id,
                'submitted_at' => $at,
                'due_at' => $dueAt,
                'business_version' => $input['target_business_version'],
                'record_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->inspections->createSubmissionCommand([
                'command_id' => $input['command_id'],
                'inspection_request_id' => $input['target_id'],
                'project_id' => $contract->projectId,
                'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => 'site.ir.submit',
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $input['target_id'],
                'metadata' => json_encode(['contractId' => $contract->id, 'workItemId' => $workItem->id, 'drawingId' => $drawing->id, 'gradeDNcrId' => $gradeDNcr?->id, 'rfiAnswerId' => $input['rfi_answer_id'], 'rfiAnswerBusinessVersion' => $input['rfi_answer_business_version'], 'inspectionWindow' => $input['inspection_window_start_date'] === null ? null : ['startDate' => $input['inspection_window_start_date'], 'endDate' => $input['inspection_window_end_date']]], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);
            $event = SiteCommittedEventEnvelope::from([
                'eventId' => $eventId,
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'source' => $recordRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id, 'roleReference' => 'contractor-site-engineer'],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $input['command_id'],
                'payload' => [
                    'kind' => 'workflow-transition',
                    'transition' => 'site.ir.submit',
                    'result' => $recordRef,
                    'evidenceRefs' => array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence),
                    ...($gradeDNcr === null ? [] : ['linkedNcrRef' => ['recordType' => 'ncr', 'recordId' => $gradeDNcr->id, 'businessVersion' => (int) $gradeDNcr->business_version]]),
                ],
            ]);
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.inspection-request',
                'aggregate_id' => $input['target_id'],
                'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
            $this->notifyEligibleInspectors($contract, $input, $eventId, $at);

            return ['status' => 'submitted', 'result' => $result];
        }, 3);
    }

    /** @param array{target_id:string,activity:string,discipline:string} $input */
    private function notifyEligibleInspectors(SiteContractSnapshot $contract, array $input, string $eventId, Carbon $at): void
    {
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $targetPath = '/dashboard/site/inspections/'.$input['target_id'].'?projectId='.$contract->projectId.'&contractId='.$contract->id;
        foreach ($this->contracts->activeExecutionAppointmentCompanyIdsForSite($contract->projectId, $contract->id, $at) as $companyId) {
            $recipients = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                $companyId,
                $contract->projectId,
                $contract->id,
                'site.ir.claim',
                self::CLAIM_ROLES,
                $at,
            );
            foreach ($recipients as $recipientId) {
                if (! $this->access->allows(new ScopedAccessRequest(
                    $recipientId,
                    'site.ir.claim',
                    $scope,
                    AppointmentRequirement::Execution,
                    $at,
                    self::CLAIM_ROLES,
                    phase: 'Execution',
                    discipline: $input['discipline'],
                    recordState: 'submitted',
                ))) {
                    continue;
                }

                $this->notifications->record(
                    'site.ir.submit:'.$eventId,
                    $recipientId,
                    $contract->projectId,
                    $contract->id,
                    'assigned',
                    $input['activity'],
                    $targetPath,
                    'site.ir.claim',
                    true,
                    $input['discipline'],
                    $at,
                    [
                        'record_type' => 'site.inspection-request',
                        'record_id' => $input['target_id'],
                        'business_version' => 1,
                    ],
                );
            }
        }
    }

    private function siteIsAvailable(SiteContractSnapshot $contract): bool
    {
        return $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    /**
     * @param  array<string,mixed>  $input
     * @param  list<FileVersionMetadata>  $evidence
     */
    private function submittedInspectionMatches(?object $inspection, SiteContractSnapshot $contract, string $accountId, object $workItem, array $evidence, array $input): bool
    {
        if ($inspection === null || $inspection->id !== $input['target_id'] || $inspection->project_id !== $contract->projectId
            || $inspection->contract_id !== $contract->id || (int) $inspection->contract_business_version !== $contract->businessVersion
            || $inspection->submitted_by_customer_account_id !== $accountId
            || (int) $inspection->business_version < $input['target_business_version']
            || $inspection->contract_work_item_id !== $workItem->id
            || $inspection->site_contractor_drawing_id !== $input['drawing_id']
            || (int) $inspection->drawing_business_version !== $input['drawing_business_version']
            || $inspection->grade_d_ncr_id !== $input['ncr_id']
            || $inspection->linked_rfi_answer_id !== $input['rfi_answer_id']
            || ($inspection->linked_rfi_answer_business_version === null ? null : (int) $inspection->linked_rfi_answer_business_version) !== $input['rfi_answer_business_version']
            || ($inspection->inspection_window_start_date === null ? null : (string) $inspection->inspection_window_start_date) !== $input['inspection_window_start_date']
            || ($inspection->inspection_window_end_date === null ? null : (string) $inspection->inspection_window_end_date) !== $input['inspection_window_end_date']
            || $inspection->location_grid !== $input['location_grid'] || $inspection->activity !== $input['activity']
            || $inspection->discipline !== $input['discipline']
            || $inspection->inspection_type !== ($workItem->inspectionClass ?? $input['inspection_type'])) {
            return false;
        }

        // MySQL JSON columns return object keys in their own canonical order, so compare
        // the stored refs key-order-insensitively (list order is still significant).
        $expectedRefs = array_map(static fn (FileVersionMetadata $version): array => $version->evidenceRef, $evidence);

        return $this->sameEvidence($inspection->evidence_refs, $expectedRefs);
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
            recordState: 'draft',
        ));
    }

    /**
     * @param  array{ncr_id:?string,ncr_business_version:?int,discipline:string,...}  $input
     */
    private function gradeDNcrLinkIsCurrent(?object $ncr, SiteContractSnapshot $contract, object $workItem, array $input): bool
    {
        if ($input['ncr_id'] === null) {
            return $input['ncr_business_version'] === null;
        }
        $gradeDDecision = $ncr === null ? null : $this->inspections->gradeDDecisionForInspection($ncr->inspection_request_id);
        if ($ncr === null || (int) $ncr->business_version !== $input['ncr_business_version']
            || $ncr->contract_id !== $contract->id || $ncr->project_id !== $contract->projectId
            || (int) $ncr->contract_business_version !== $contract->businessVersion
            || $ncr->contract_work_item_id !== $workItem->id || $ncr->discipline !== $input['discipline']
            || $gradeDDecision === null || $gradeDDecision->id !== $ncr->grade_d_decision_id
            || $this->gradeDNcrs->latestDecision($ncr->id)?->decision === 'closed') {
            return false;
        }

        return ! $this->inspections->activeGradeDRedoExistsForNcr($ncr->id);
    }

    /** @param array<string,mixed> $input */
    private function rfiAnswerLinkIsCurrent(string $accountId, SiteContractSnapshot $contract, array $input): bool
    {
        if ($input['rfi_answer_id'] === null) {
            return $input['rfi_answer_business_version'] === null && ! $input['rfi_reinspection_follow_up'];
        }
        if (! is_int($input['rfi_answer_business_version'])
            || ! $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'site.rfi.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::SUBMIT_ROLES,
                phase: 'Execution',
                recordState: 'answered',
            ))) {
            return false;
        }

        $answer = $this->rfis->answerForSubmitterInContract(
            $input['rfi_answer_id'],
            $input['rfi_answer_business_version'],
            $contract->projectId,
            $contract->id,
            $contract->businessVersion,
            $accountId,
        );
        if ($answer === null) {
            return false;
        }

        return $input['rfi_reinspection_follow_up']
            ? (bool) $answer->requires_reinspection
            : ! (bool) $answer->requires_reinspection;
    }

    /**
     * @param  list<string>  $ids
     * @param  array<string,mixed>  $input
     * @return list<FileVersionMetadata>|null
     */
    private function submissionEvidence(array $ids, SiteContractSnapshot $contract, string $accountId, string $companyId, array $input): ?array
    {
        $versions = [];
        foreach ($ids as $id) {
            $version = $this->fileVersions->findOriginalVersionForOwner(
                $id,
                $contract->projectId,
                $companyId,
                'inspection-request',
                $input['target_id'],
                $input['target_business_version'],
                $contract->id,
            );
            if ($version === null || $version->uploaderActorId !== $accountId
                || ! $this->evidenceBelongsToInspection($version, $contract, $companyId, $input)) {
                return null;
            }
            $versions[] = $version;
        }

        return count($versions) === count(array_unique($ids)) ? $versions : null;
    }

    /** @param array<string,mixed> $input */
    private function evidenceBelongsToInspection(FileVersionMetadata $version, SiteContractSnapshot $contract, string $companyId, array $input): bool
    {
        $scope = $version->evidenceRef['scope'] ?? null;
        $owner = $version->evidenceRef['owningBusinessVersion'] ?? null;

        return is_array($scope) && is_array($owner)
            && ($scope['projectId'] ?? null) === $contract->projectId
            && ($scope['companyId'] ?? null) === $companyId
            && ($scope['contractId'] ?? null) === $contract->id
            && ($owner['recordType'] ?? null) === 'inspection-request'
            && ($owner['recordId'] ?? null) === $input['target_id']
            && (int) ($owner['businessVersion'] ?? 0) === $input['target_business_version'];
    }

    /** @param array<string,mixed> $input */
    private function approvedCurrentDesignSourceIsExact(SiteContractSnapshot $contract, ?object $drawing, array $input): bool
    {
        if ($drawing === null || $drawing->contract_id !== $contract->id || $drawing->project_id !== $contract->projectId
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || $drawing->discipline !== $input['discipline'] || $drawing->status !== 'approved-for-field'
            || (int) $drawing->business_version !== $input['drawing_business_version']) {
            return false;
        }

        $design = $this->designRevisions->findCurrentApproved(
            $contract->projectId,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
        );

        return $design !== null && SiteDisciplineMap::covers($design->discipline, $drawing->discipline);
    }

    private function contractorDrawingEvidenceIsExact(SiteContractSnapshot $contract, ?object $drawing): bool
    {
        if ($drawing === null) {
            return false;
        }
        $evidenceBusinessVersion = $this->drawingEvidenceBusinessVersion($drawing);
        if ($evidenceBusinessVersion === null) {
            return false;
        }
        $version = $this->fileVersions->findOriginalVersionForOwner(
            $drawing->file_version_id,
            $contract->projectId,
            $contract->awardedCompanyId,
            'shop-drawing',
            $drawing->id,
            $evidenceBusinessVersion,
            $contract->id,
        );
        if ($version === null || $version->uploaderCompanyId !== $contract->awardedCompanyId) {
            return false;
        }

        $scope = $version->evidenceRef['scope'] ?? null;
        $owner = $version->evidenceRef['owningBusinessVersion'] ?? null;

        return is_array($scope) && is_array($owner)
            && ($scope['projectId'] ?? null) === $contract->projectId
            && ($scope['companyId'] ?? null) === $contract->awardedCompanyId
            && ($scope['contractId'] ?? null) === $contract->id
            && ($owner['recordType'] ?? null) === 'shop-drawing'
            && ($owner['recordId'] ?? null) === $drawing->id
            && (int) ($owner['businessVersion'] ?? 0) === $evidenceBusinessVersion
            && $this->sameEvidence($drawing->evidence_ref, $version->evidenceRef);
    }

    private function drawingEvidenceBusinessVersion(object $drawing): ?int
    {
        $evidence = is_string($drawing->evidence_ref) ? json_decode($drawing->evidence_ref, true) : $drawing->evidence_ref;
        $owner = is_array($evidence) ? ($evidence['owningBusinessVersion'] ?? null) : null;
        $businessVersion = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;

        return is_int($businessVersion) && $businessVersion > 0 ? $businessVersion : null;
    }

    /** @param array<mixed> $resolved */
    private function sameEvidence(mixed $stored, array $resolved): bool
    {
        if (is_string($stored)) {
            $stored = json_decode($stored, true);
        }
        if (! is_array($stored)) {
            return false;
        }

        return hash_equals(
            hash('sha256', json_encode($this->sortKeys($stored), JSON_THROW_ON_ERROR)),
            hash('sha256', json_encode($this->sortKeys($resolved), JSON_THROW_ON_ERROR)),
        );
    }

    /**
     * @param  array<mixed>  $value
     * @return array<mixed>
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

    /** @param array<string,mixed> $input */
    private function fingerprint(string $accountId, array $input): string
    {
        return hash('sha256', json_encode(['actorId' => $accountId, 'command' => $input], JSON_THROW_ON_ERROR));
    }

    /** @return array<string,mixed> */
    private function decodeResult(mixed $result): array
    {
        if (! is_string($result)) {
            return [];
        }
        $decoded = json_decode($result, true, 512, JSON_THROW_ON_ERROR);
        if (! is_array($decoded)) {
            return [];
        }
        $decoded['outcome'] = 'historical-result';

        return $decoded;
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function recordRef(string $id, int $businessVersion): array
    {
        return ['recordType' => 'inspection-request', 'recordId' => $id, 'businessVersion' => $businessVersion];
    }
}
