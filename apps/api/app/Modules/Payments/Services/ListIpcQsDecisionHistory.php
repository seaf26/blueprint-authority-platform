<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Repositories\Contracts\IpcQsDecisionHistoryReader;

final readonly class ListIpcQsDecisionHistory
{
    public const PAGE_SIZE = 100;

    public const MAX_PAGE = 1_000_000;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcQsDecisionHistoryReader $history,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page?:int,pageSize?:int,hasNext?:bool,hasPrevious?:bool} */
    public function execute(User $user, string $contractId, int $page): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->canRead($account->id, $account->company_id, $contract)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $rows = $this->history->decisionsForContract($contract->id, $contract->projectId, self::PAGE_SIZE + 1, ($page - 1) * self::PAGE_SIZE);
        $hasNext = $page < self::MAX_PAGE && count($rows) > self::PAGE_SIZE;
        $items = array_map(static fn (object $decision): array => [
            'decisionRef' => [
                'recordType' => 'ipc-qs-decision',
                'recordId' => $decision->decision_id,
                'businessVersion' => (int) $decision->decision_business_version,
            ],
            'claimRef' => [
                'recordType' => 'ipc-version',
                'recordId' => $decision->claim_id,
                'businessVersion' => (int) $decision->decision_target_business_version,
            ],
            'claimBusinessVersion' => (int) $decision->claim_business_version,
            'contractRef' => [
                'recordType' => 'contract',
                'recordId' => $contract->id,
                'businessVersion' => (int) $decision->claim_contract_business_version,
            ],
            'projectId' => $decision->project_id,
            'status' => 'qs-certified',
            'certifiedQuantity' => (string) $decision->certified_quantity,
            'reductionReason' => $decision->reduction_reason,
            'recordedAt' => $decision->decided_at,
            'lines' => array_map(static fn (object $line): array => [
                'claimLineId' => $line->line_id,
                'workItemId' => $line->work_item_id,
                'acceptedQuantityRef' => [
                    'recordType' => 'accepted-quantity',
                    'recordId' => $line->accepted_quantity_id,
                    'businessVersion' => (int) $line->accepted_quantity_business_version,
                ],
                'acceptedQuantity' => (string) $line->accepted_quantity,
                'submittedQuantity' => (string) $line->submitted_quantity,
                'measuredQuantity' => $line->measured_quantity,
                'certifiedQuantity' => $line->certified_quantity,
                'reductionReason' => $line->line_reduction_reason,
                'unit' => $line->unit,
            ], $decision->lines),
        ], array_slice($rows, 0, self::PAGE_SIZE));

        return ['status' => 'ready', 'items' => $items, 'page' => $page, 'pageSize' => self::PAGE_SIZE, 'hasNext' => $hasNext, 'hasPrevious' => $page > 1];
    }

    private function canRead(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        $isContractParty = in_array($companyId, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);
        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $contractRead = $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'contract.read',
            $scope,
            $isContractParty ? AppointmentRequirement::None : AppointmentRequirement::Execution,
            now(),
            phase: 'Contracts',
            recordState: $contract->state,
        ));
        if ($contractRead) {
            return true;
        }

        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'payments.ipc.qs-certify',
            $scope,
            AppointmentRequirement::Execution,
            now(),
            ['execution-quantity-surveyor'],
            phase: 'Execution',
            recordState: 'submitted',
        ));
    }
}
