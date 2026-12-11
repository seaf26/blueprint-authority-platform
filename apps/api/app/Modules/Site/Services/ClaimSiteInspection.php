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
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final readonly class ClaimSiteInspection
{
    /** @var list<string> */
    private const CLAIM_ROLES = ['execution-site-engineer'];

    /** @var list<string> Owner decision 11 Dec 2026: the Resident Engineer may send a new request to one engineer. */
    private const SEND_ROLES = ['execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
        private CustomerAccountRepository $accounts,
        private RecordSiteNotification $notifications,
    ) {}

    /** @param array{command_id:string} $input
     * @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $inspectionId, array $input): array
    {
        return $this->commit($user, $contractId, $inspectionId, $input['command_id'], null);
    }

    /**
     * Owner decision 11 Dec 2026: the Resident Engineer sends a new (not yet taken) request straight to one site
     * engineer of their own company. It is recorded as that engineer's claim, plus an assignment with no previous holder,
     * so the engineer's queue, the response window and a later move work exactly as after a normal claim.
     *
     * @param  array{command_id:string,target_account_id:string}  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function send(User $user, string $contractId, string $inspectionId, array $input): array
    {
        return $this->commit($user, $contractId, $inspectionId, $input['command_id'], $input['target_account_id']);
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    private function commit(User $user, string $contractId, string $inspectionId, string $commandId, ?string $targetId): array
    {
        $input = ['command_id' => $commandId];
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($user, $account, $contractId, $inspectionId, $input, $targetId): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }

            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if (! $this->siteIsAvailable($contract)) {
                return ['status' => 'inaccessible'];
            }

            $fingerprint = hash('sha256', json_encode($targetId === null ? [
                'contractId' => $contract->id,
                'inspectionId' => $inspectionId,
                'actorId' => $account->id,
            ] : [
                'contractId' => $contract->id,
                'inspectionId' => $inspectionId,
                'actorId' => $account->id,
                'targetAccountId' => $targetId,
                'transition' => 'site.ir.send',
            ], JSON_THROW_ON_ERROR));
            // Who will hold the request: the person claiming, or the engineer the Resident Engineer chose.
            $assignee = $currentAccount;
            if ($targetId !== null) {
                // Only the Resident Engineer may send; checked before anything about the chosen engineer.
                if (! $this->access->allows(new ScopedAccessRequest(
                    $currentAccount->id, 'site.ir.claim', ScopedGrantScope::contract($contract->projectId, $contract->id),
                    AppointmentRequirement::Execution, now(), self::SEND_ROLES, phase: 'Execution', recordState: 'claimed',
                ))) {
                    return ['status' => 'denied'];
                }
                $assignee = $this->accounts->findWithCompany($targetId);
                if ($assignee === null || $assignee->status !== 'active' || $assignee->company_id !== $currentAccount->company_id
                    || $assignee->id === $currentAccount->id) {
                    return ['status' => 'target-unavailable'];
                }
            }

            $request = $this->inspections->inspectionForUpdate($inspectionId);
            if ($request === null || $request->contract_id !== $contract->id || $request->project_id !== $contract->projectId) {
                return ['status' => 'inaccessible'];
            }

            $priorCommand = $this->inspections->claimForCommand($input['command_id']);
            $isReplay = $priorCommand !== null;
            if ($priorCommand !== null) {
                if (! hash_equals($priorCommand->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }
                $claimForRequest = $this->inspections->claimForRequest($request->id);
                if ($priorCommand->inspection_request_id !== $request->id
                    || $priorCommand->customer_account_id !== $assignee->id
                    || $claimForRequest === null
                    || $claimForRequest->command_id !== $priorCommand->command_id
                    || $claimForRequest->customer_account_id !== $assignee->id
                    || (int) $claimForRequest->record_version !== (int) $priorCommand->record_version
                    || $request->state !== 'claimed') {
                    return ['status' => 'denied'];
                }
            } elseif ($request->state !== 'submitted' || $this->inspections->claimForRequest($request->id) !== null) {
                return ['status' => 'already-claimed'];
            }

            if (! SiteGradeDisputeReleaseGate::allows($request)) {
                return ['status' => 'release-required'];
            }

            $handover = $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
            if ((int) $request->contract_business_version !== $contract->businessVersion
                || $handover === null
                || $handover->handoverId !== $request->handover_id
                || $handover->revisionId !== $request->handover_revision_id
                || $handover->businessVersion !== (int) $request->handover_business_version) {
                return ['status' => 'stale-source'];
            }

            $workItem = $this->contracts->workItemForSite($contract->id, $request->contract_work_item_id, $contract->businessVersion);
            $drawing = $this->inspections->contractorDrawing($request->site_contractor_drawing_id);
            if ($workItem === null || ! SiteDisciplineMap::covers($workItem->discipline, $request->discipline)
                || $workItem->contractBusinessVersion !== $contract->businessVersion
                || $workItem->sourceFileVersionId !== $contract->termsFileVersionId
                || ! $this->approvedCurrentDesignSourceIsExact($contract, $drawing, $request)
                || ! $this->contractorDrawingEvidenceIsExact($contract, $drawing)) {
                return ['status' => 'stale-source'];
            }
            if ($targetId !== null && ! $this->access->allows(new ScopedAccessRequest(
                $currentAccount->id, 'site.ir.claim', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution, now(), self::SEND_ROLES, phase: 'Execution',
                discipline: $request->discipline, recordState: 'claimed',
            ))) {
                return ['status' => 'denied'];
            }
            if (! $this->authorized($assignee->id, $contract, $request->discipline, $isReplay ? 'submitted' : $request->state)) {
                return ['status' => $targetId === null ? 'denied' : 'target-unavailable'];
            }

            $appointmentId = $this->contracts->activeExecutionAppointmentId(
                $currentAccount->company_id,
                $contract->projectId,
                $contract->id,
                now(),
            );
            if ($appointmentId === null) {
                return ['status' => 'denied'];
            }

            if ($isReplay) {
                return ['status' => 'replayed', 'result' => $this->result($priorCommand)];
            }

            $at = now();
            $claimId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            $claim = [
                'id' => $claimId,
                'inspection_request_id' => $request->id,
                'customer_account_id' => $assignee->id,
                'consultant_company_id' => $account->company_id,
                'execution_appointment_id' => $appointmentId,
                'command_id' => $input['command_id'],
                'command_fingerprint' => $fingerprint,
                'claimed_at' => $at,
                'record_version' => 1,
                'created_at' => $at,
                'updated_at' => $at,
            ];
            $this->inspections->createClaim($claim);
            if (! $this->inspections->markClaimed($request, $at)) {
                throw new RuntimeException('The Site inspection state changed while it was being claimed.');
            }

            $assignmentId = $targetId === null ? null : (string) Str::uuid();
            $this->inspections->appendAudit([
                'id' => (string) Str::uuid(),
                'action' => $targetId === null ? 'site.ir.claim' : 'site.ir.send',
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $contract->projectId,
                'record_id' => $request->id,
                'metadata' => json_encode($targetId === null
                    ? ['claimId' => $claimId, 'appointmentId' => $appointmentId]
                    : ['claimId' => $claimId, 'appointmentId' => $appointmentId, 'assignmentId' => $assignmentId, 'toAccountId' => $assignee->id],
                    JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
            ]);

            $sourceRef = [
                'recordType' => 'inspection-request',
                'recordId' => $request->id,
                'businessVersion' => ((int) $request->business_version) + 1,
            ];
            $event = [
                'eventId' => $eventId,
                'eventType' => 'workflow.transition.committed',
                'schemaVersion' => 2,
                'producer' => ['name' => 'site-contract', 'version' => '1.0.0'],
                'source' => $sourceRef,
                'scope' => ['projectId' => $contract->projectId, 'contractId' => $contract->id],
                'occurredAt' => $at->toISOString(),
                'recordedAt' => $at->toISOString(),
                'attribution' => ['actorId' => $account->id, 'organisationId' => $account->company_id,
                    'roleReference' => $targetId === null ? 'execution-site-engineer' : 'execution-resident-engineer'],
                'correlationId' => (string) Str::uuid(),
                'causationId' => $input['command_id'],
                'payload' => $targetId === null
                    ? ['kind' => 'workflow-transition', 'transition' => 'site.ir.claim', 'result' => $sourceRef, 'evidenceRefs' => []]
                    : ['kind' => 'workflow-transition', 'transition' => 'site.ir.send', 'result' => $sourceRef,
                        'assignmentRef' => ['recordType' => 'inspection-assignment', 'recordId' => $assignmentId, 'businessVersion' => 1],
                        'assignedToAccountId' => $assignee->id, 'evidenceRefs' => []],
            ];
            $this->inspections->appendOutboxMessage([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'workflow.transition.committed',
                'schema_version' => 2,
                'aggregate_type' => 'site.inspection-request',
                'aggregate_id' => $request->id,
                'scope_company_id' => $account->company_id,
                'scope_project_id' => $contract->projectId,
                'payload' => json_encode($event, JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);

            if ($targetId !== null) {
                $result = $this->result((object) $claim);
                $this->inspections->createReassignment([
                    'id' => $assignmentId, 'inspection_request_id' => $request->id, 'command_id' => $input['command_id'],
                    'command_fingerprint' => $fingerprint, 'actor_customer_account_id' => $account->id,
                    'from_customer_account_id' => null, 'to_customer_account_id' => $assignee->id,
                    'execution_appointment_id' => $appointmentId, 'source_record_version' => (int) $request->record_version,
                    'result_business_version' => ((int) $request->business_version) + 1,
                    'result_record_version' => ((int) $request->record_version) + 1,
                    'result' => json_encode($result, JSON_THROW_ON_ERROR), 'occurred_at' => $at,
                ]);
                // The engineer is told, the same way as when a taken request is moved to them.
                $this->notifications->record($eventId, $assignee->id, $contract->projectId, $contract->id, 'assigned',
                    $request->activity, '/dashboard/site?projectId='.$contract->projectId.'&contractId='.$contract->id.'#site-inspection-'.$request->id,
                    'site.ir.claim', true, $request->discipline, $at, [
                        'record_type' => 'site.inspection-reassignment',
                        'record_id' => $assignmentId,
                        'business_version' => 1,
                    ]);
            }

            return ['status' => 'claimed', 'result' => $this->result((object) $claim)];
        }, 3);
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract, string $discipline, string $state): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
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

    private function approvedCurrentDesignSourceIsExact(SiteContractSnapshot $contract, ?object $drawing, object $request): bool
    {
        if ($drawing === null || $drawing->contract_id !== $contract->id || $drawing->project_id !== $contract->projectId
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || $drawing->discipline !== $request->discipline || $drawing->status !== 'approved-for-field'
            || (int) $drawing->business_version !== (int) $request->drawing_business_version
            || $drawing->id !== $request->site_contractor_drawing_id) {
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
        if ($version === null) {
            return false;
        }

        $evidence = $version->evidenceRef;
        $scope = $evidence['scope'] ?? null;
        $owner = $evidence['owningBusinessVersion'] ?? null;
        if (! is_array($scope) || ! is_array($owner)
            || ($scope['projectId'] ?? null) !== $contract->projectId
            || ($scope['companyId'] ?? null) !== $contract->awardedCompanyId
            || ($scope['contractId'] ?? null) !== $contract->id
            || ($owner['recordType'] ?? null) !== 'shop-drawing'
            || ($owner['recordId'] ?? null) !== $drawing->id
            || (int) ($owner['businessVersion'] ?? 0) !== $evidenceBusinessVersion
            || $version->id !== $drawing->file_version_id
            || $version->uploaderCompanyId !== $contract->awardedCompanyId) {
            return false;
        }

        return $this->sameEvidence($drawing->evidence_ref, $evidence);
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

    /** @return array<string,mixed> */
    private function result(object $claim): array
    {
        return [
            'claim_id' => $claim->id,
            'inspection_request_id' => $claim->inspection_request_id,
            'customer_account_id' => $claim->customer_account_id,
            'consultant_company_id' => $claim->consultant_company_id,
            'claimed_at' => $claim->claimed_at,
            'record_version' => (int) $claim->record_version,
        ];
    }
}
