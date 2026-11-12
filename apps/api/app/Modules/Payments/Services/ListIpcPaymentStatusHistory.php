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
use App\Modules\Payments\Repositories\Contracts\IpcPaymentStatusHistoryReader;

final readonly class ListIpcPaymentStatusHistory
{
    private const PAYMENT_UNAVAILABLE_MESSAGE = 'Current contract payment terms, rate, deduction, due-date, bank-evidence, and transfer sources are required before payment can be available.';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private IpcPaymentStatusHistoryReader $history,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }
        if (! $this->canRead($account->id, $account->company_id, $contract)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = array_map(fn (object $instruction): array => [
            'instructionRef' => [
                'recordType' => 'ipc-owner-instruction',
                'recordId' => $instruction->instruction_id,
                'businessVersion' => (int) $instruction->instruction_business_version,
            ],
            'ipcVersionRef' => [
                'recordType' => 'ipc-version',
                'recordId' => $instruction->claim_id,
                'businessVersion' => (int) $instruction->claim_business_version,
            ],
            'qsDecisionRef' => [
                'recordType' => 'ipc-qs-decision',
                'recordId' => $instruction->qs_decision_id,
                'businessVersion' => (int) $instruction->qs_decision_business_version,
            ],
            'reCertificationRef' => [
                'recordType' => 'ipc-re-certification',
                'recordId' => $instruction->re_certification_id,
                'businessVersion' => (int) $instruction->re_certification_business_version,
            ],
            'issuedAt' => $instruction->issued_at,
            'status' => 'OwnerApproved',
            ...$this->settlementProjection($instruction),
        ], $this->history->ownerInstructionHistoryForContract($contract->id, $contract->projectId));

        return ['status' => 'ready', 'items' => $items];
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

    /** @return array{paymentStatus:string,paymentAvailability:array<string,string>} */
    private function settlementProjection(object $instruction): array
    {
        $payable = $instruction->payable_amount_minor;
        $currency = $instruction->payable_currency;
        $paid = $instruction->verified_paid_minor;
        $invalidInstallments = (int) ($instruction->invalid_installment_count ?? 0);
        if ($payable === null && $paid === null) {
            return [
                'paymentStatus' => 'Unpaid',
                'paymentAvailability' => ['status' => 'Unavailable', 'missingSource' => self::PAYMENT_UNAVAILABLE_MESSAGE],
            ];
        }

        $payableMinor = filter_var($payable, FILTER_VALIDATE_INT, ['options' => ['min_range' => 1, 'max_range' => 99999999999999]]);
        $paidMinor = filter_var($paid ?? 0, FILTER_VALIDATE_INT, ['options' => ['min_range' => 0, 'max_range' => 99999999999999]]);
        if ($payable === null || $currency === null || ! preg_match('/^[A-Z]{3}$/', (string) $currency)
            || $invalidInstallments > 0 || $payableMinor === false || $paidMinor === false) {
            return [
                'paymentStatus' => 'Unavailable',
                'paymentAvailability' => ['status' => 'Unavailable', 'missingSource' => 'The exact Owner-approved payable or its verified installment source is inconsistent.'],
            ];
        }

        try {
            $projection = IpcPaymentSettlementProjection::from($payableMinor, $paidMinor);
        } catch (\DomainException) {
            return [
                'paymentStatus' => 'Unavailable',
                'paymentAvailability' => ['status' => 'Unavailable', 'missingSource' => 'The exact Owner-approved payable or its verified installment source is inconsistent.'],
            ];
        }

        return [
            'paymentStatus' => $projection['paymentStatus'],
            'paymentAvailability' => $projection['paymentAvailability'],
        ];
    }
}
