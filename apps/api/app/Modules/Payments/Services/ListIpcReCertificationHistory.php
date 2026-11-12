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
use App\Modules\Payments\Repositories\Contracts\IpcReCertificationHistoryReader;

final readonly class ListIpcReCertificationHistory
{
    public const PAGE_SIZE = 100;

    public const MAX_PAGE = 1_000_000;

    private const TERMS_UNAVAILABLE = 'Current contract payment-period and due-date terms are unavailable.';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcReCertificationHistoryReader $history,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page?:int,pageSize?:int,hasNext?:bool,hasPrevious?:bool} */
    public function execute(User $user, string $contractId, int $page): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! $this->canRead($account->id, $account->company_id, $contract)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $rows = $this->history->certificationsForContract($contract->id, $contract->projectId, self::PAGE_SIZE + 1, ($page - 1) * self::PAGE_SIZE);
        $hasNext = $page < self::MAX_PAGE && count($rows) > self::PAGE_SIZE;
        $items = array_map(static fn (object $row): array => [
            'certificationRef' => ['recordType' => 'ipc-re-certification', 'recordId' => $row->certification_id, 'businessVersion' => (int) $row->certification_business_version],
            'claimRef' => ['recordType' => 'ipc-version', 'recordId' => $row->claim_id, 'businessVersion' => (int) $row->target_business_version],
            'claimBusinessVersion' => (int) $row->target_business_version,
            'contractRef' => ['recordType' => 'contract', 'recordId' => $contract->id, 'businessVersion' => (int) $row->contract_business_version],
            'projectId' => $row->project_id,
            'qsDecisionRef' => ['recordType' => 'ipc-qs-decision', 'recordId' => $row->qs_decision_id, 'businessVersion' => (int) $row->qs_decision_business_version],
            'state' => 're-certified',
            'certifiedQuantity' => (string) $row->certified_quantity,
            'clockStartedAt' => $row->clock_started_at,
            'paymentAvailability' => ['status' => 'Unavailable', 'missingSource' => self::TERMS_UNAVAILABLE],
        ], array_slice($rows, 0, self::PAGE_SIZE));

        return ['status' => 'ready', 'items' => $items, 'page' => $page, 'pageSize' => self::PAGE_SIZE, 'hasNext' => $hasNext, 'hasPrevious' => $page > 1];
    }

    private function canRead(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        $isContractParty = in_array($companyId, [$contract->ownerCompanyId, $contract->awardedCompanyId], true);

        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'contract.read',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            $isContractParty ? AppointmentRequirement::None : AppointmentRequirement::Execution,
            now(),
            phase: 'Contracts',
            recordState: $contract->state,
        ));
    }
}
