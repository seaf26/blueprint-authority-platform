<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;

final readonly class SiteInspectionQueue
{
    /** @var list<string> */
    private const CLAIM_ROLES = ['execution-site-engineer'];

    /** @var list<string> */
    private const REASSIGNMENT_ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private SiteInspectionDeadline $deadlines,
        private SiteInspectionResponseWindow $responseWindows,
        private ScopedAccessGrantRepository $grants,
        private CustomerAccountRepository $accounts,
    ) {}

    /**
     * Owner decision 11 Dec 2026: the Resident Engineer's list of new requests nobody has taken yet, each with the
     * site engineers of the RE's company who may take it, so the RE can send it straight to one of them.
     *
     * @return array{status:string,items:list<array<string,mixed>>}
     */
    public function toSend(User $user, string $contractId): array
    {
        return $this->list($user, $contractId, true);
    }

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId, bool $toSend = false): array
    {
        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        $handover = $contract === null ? null : $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
        if ($contract === null || $actor === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $handover === null) {
            // Do not disclose whether an inaccessible Contract exists.
            return ['status' => 'inaccessible', 'items' => []];
        }

        $rows = $this->inspections->openForContract($contract->projectId, $contract->id);
        $actorAppointmentId = $toSend
            ? $this->contracts->activeExecutionAppointmentId($actor->company_id, $contract->projectId, $contract->id, now())
            : null;
        if ($toSend && $actorAppointmentId === null) {
            return ['status' => 'ready', 'items' => []];
        }

        $items = [];
        foreach ($rows as $row) {
            if ($toSend && ($row->state !== 'submitted' || ! $this->canReassign($actor->id, $contract, $row->discipline))) {
                continue;
            }
            $canClaim = ! $toSend && $this->canClaim($actor->id, $contract, $row->discipline, $row->state === 'submitted' ? 'submitted' : 'claimed');
            $canReassign = $row->state === 'claimed' && $row->current_assignee_company_id === $actor->company_id
                && $this->canReassign($actor->id, $contract, $row->discipline);
            if (! $toSend && (($row->state === 'submitted' && ! $canClaim) || ($row->state === 'claimed' && ! $canClaim && ! $canReassign))) {
                continue;
            }
            if ($row->state === 'claimed' && $row->current_assignee_company_id !== $actor->company_id) {
                continue;
            }
            if ($row->contract_id !== $contract->id || $row->project_id !== $contract->projectId
                || (int) $row->contract_business_version !== $contract->businessVersion
                || $handover->handoverId !== $row->handover_id
                || $handover->revisionId !== $row->handover_revision_id
                || $handover->businessVersion !== (int) $row->handover_business_version) {
                continue;
            }
            if (($row->inspection_window_start_date === null) !== ($row->inspection_window_end_date === null)
                || ($row->inspection_window_start_date !== null
                    && $row->inspection_window_end_date < $row->inspection_window_start_date)) {
                continue;
            }

            $item = $this->contracts->workItemForSite($contract->id, $row->contract_work_item_id, $contract->businessVersion);
            if ($item === null || $item->contractBusinessVersion !== (int) $row->contract_business_version
                || $item->sourceFileVersionId !== $contract->termsFileVersionId || ! SiteDisciplineMap::covers($item->discipline, $row->discipline)) {
                continue;
            }
            if (! $this->currentDrawingSourceIsExact($contract, $row)) {
                continue;
            }

            $clock = $this->deadlines->forInspection($row);
            $responseWindow = $clock['adjustedDueAt'] === null
                ? null
                : $this->responseWindows->forInspection($row, $clock['adjustedDueAt']);
            $assignableAccounts = $toSend ? $this->engineersWhoMayTake($actor->company_id, $contract, $row->discipline, $actorAppointmentId) : [];
            $currentAssignee = null;
            if ($row->state === 'claimed') {
                $current = $this->accounts->find($row->current_assignee_account_id);
                if ($current !== null) {
                    $currentAssignee = ['id' => $current->id, 'label' => $current->label];
                }
                if ($canReassign) {
                    $candidateIds = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
                        $actor->company_id, $contract->projectId, $contract->id, 'site.ir.claim', self::CLAIM_ROLES, now(),
                    );
                    foreach ($candidateIds as $candidateId) {
                        if ($candidateId === $row->current_assignee_account_id) {
                            continue;
                        }
                        $candidate = $this->accounts->find($candidateId);
                        if ($candidate !== null && $candidate->status === 'active' && $candidate->company_id === $actor->company_id
                            && $this->contracts->activeExecutionAppointmentId($candidate->company_id, $contract->projectId, $contract->id, now()) === $row->current_appointment_id
                            && $this->access->allows(new ScopedAccessRequest($candidate->id, 'site.ir.claim', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), self::CLAIM_ROLES, phase: 'Execution', discipline: $row->discipline, recordState: 'claimed'))) {
                            $assignableAccounts[] = ['id' => $candidate->id, 'label' => $candidate->label];
                        }
                    }
                }
            }

            $items[] = [
                'id' => $row->id,
                'inspection_number' => $row->inspection_number === null ? null : (int) $row->inspection_number,
                'state' => $row->state === 'submitted' ? 'open' : 'claimed',
                'record_version' => (int) $row->record_version,
                'current_assignee' => $currentAssignee,
                'assignable_accounts' => $assignableAccounts,
                'work_item' => [
                    'id' => $row->contract_work_item_id,
                    'code' => $item->itemCode,
                    'description' => $item->description,
                    'discipline' => $item->discipline,
                    'unit' => $item->unit,
                    'contract_location' => $item->location,
                ],
                'location_grid' => $row->location_grid,
                'inspection_window_start_date' => $row->inspection_window_start_date ?? null,
                'inspection_window_end_date' => $row->inspection_window_end_date ?? null,
                'activity' => $row->activity,
                'inspection_type' => $row->inspection_type,
                'submitted_at' => Carbon::parse($row->submitted_at, 'UTC')->toISOString(),
                'due_at' => $row->due_at === null ? null : Carbon::parse($row->due_at, 'UTC')->toISOString(),
                'original_due_at' => $clock['originalDueAt']?->toISOString(),
                'adjusted_due_at' => $clock['adjustedDueAt']?->toISOString(),
                'response_window_started_at' => $responseWindow === null ? null : $responseWindow['startsAt']->toISOString(),
                'response_window_ends_at' => $responseWindow === null ? null : $responseWindow['endsAt']->toISOString(),
            ];
            if ($toSend) {
                // So the resident engineer can be told which discipline no engineer has yet (owner decision 12 Dec 2026).
                $items[array_key_last($items)]['discipline'] = $row->discipline;
            }
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return list<array{id:string,label:string}> */
    private function engineersWhoMayTake(string $companyId, SiteContractSnapshot $contract, string $discipline, string $appointmentId): array
    {
        $engineers = [];
        $candidateIds = $this->grants->activeCandidateCustomerAccountIdsForContractAction(
            $companyId, $contract->projectId, $contract->id, 'site.ir.claim', self::CLAIM_ROLES, now(),
        );
        foreach ($candidateIds as $candidateId) {
            $candidate = $this->accounts->find($candidateId);
            if ($candidate !== null && $candidate->status === 'active' && $candidate->company_id === $companyId
                && $this->contracts->activeExecutionAppointmentId($companyId, $contract->projectId, $contract->id, now()) === $appointmentId
                && $this->canClaim($candidate->id, $contract, $discipline, 'submitted')) {
                $engineers[] = ['id' => $candidate->id, 'label' => $candidate->label];
            }
        }

        return $engineers;
    }

    private function currentDrawingSourceIsExact(SiteContractSnapshot $contract, object $request): bool
    {
        $drawing = $this->inspections->contractorDrawing($request->site_contractor_drawing_id);
        if ($drawing === null || $drawing->id !== $request->site_contractor_drawing_id
            || $drawing->project_id !== $contract->projectId || $drawing->contract_id !== $contract->id
            || $drawing->contractor_company_id !== $contract->awardedCompanyId
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || $drawing->discipline !== $request->discipline || $drawing->status !== 'approved-for-field'
            || (int) $drawing->business_version !== (int) $request->drawing_business_version) {
            return false;
        }

        $design = $this->designRevisions->findCurrentApproved(
            $contract->projectId,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
        );
        if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $drawing->discipline)) {
            return false;
        }

        $evidence = is_string($drawing->evidence_ref) ? json_decode($drawing->evidence_ref, true) : $drawing->evidence_ref;
        $owner = is_array($evidence) ? ($evidence['owningBusinessVersion'] ?? null) : null;
        $evidenceBusinessVersion = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
        if (! is_int($evidenceBusinessVersion) || $evidenceBusinessVersion < 1) {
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
        if ($version === null || $version->id !== $drawing->file_version_id || $version->uploaderCompanyId !== $contract->awardedCompanyId) {
            return false;
        }

        $resolved = $version->evidenceRef;
        $scope = $resolved['scope'] ?? null;
        $resolvedOwner = $resolved['owningBusinessVersion'] ?? null;
        if (! is_array($scope) || ! is_array($resolvedOwner)
            || ($scope['projectId'] ?? null) !== $contract->projectId
            || ($scope['companyId'] ?? null) !== $contract->awardedCompanyId
            || ($scope['contractId'] ?? null) !== $contract->id
            || ($resolvedOwner['recordType'] ?? null) !== 'shop-drawing'
            || ($resolvedOwner['recordId'] ?? null) !== $drawing->id
            || (int) ($resolvedOwner['businessVersion'] ?? 0) !== $evidenceBusinessVersion) {
            return false;
        }

        return $this->sameEvidence($evidence, $resolved);
    }

    /**
     * @param  array<mixed>  $right
     */
    private function sameEvidence(mixed $left, array $right): bool
    {
        if (is_string($left)) {
            $left = json_decode($left, true);
        }
        if (! is_array($left)) {
            return false;
        }

        return hash_equals(
            hash('sha256', json_encode($this->sortKeys($left), JSON_THROW_ON_ERROR)),
            hash('sha256', json_encode($this->sortKeys($right), JSON_THROW_ON_ERROR)),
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

    private function canClaim(string $accountId, SiteContractSnapshot $contract, string $discipline, string $state): bool
    {
        return $contract->state === 'Active'
            && $contract->siteActivation === 'Available'
            && $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'site.ir.claim',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                self::CLAIM_ROLES,
                phase: 'Execution',
                discipline: $discipline,
                recordState: $state,
            ));
    }

    private function canReassign(string $accountId, SiteContractSnapshot $contract, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.ir.claim',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::Execution,
            now(),
            self::REASSIGNMENT_ROLES,
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'claimed',
        ));
    }
}
