<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Contracts\AdvancePaymentReader;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * The advance, the settlements, the retention and what has been taken back so far (spec 363, sections 6, 9 and 12). Who sees amounts is
 * the same as on certificates; everyone else who can read the contract sees only where each payment stands.
 */
final readonly class ReadContractPayments
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private AdvancePaymentReader $advance,
        private RetentionRelease $retention,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return ['status' => 'not-found'];
        }
        $row = DB::table('contracts')->where('id', $contractId)->first();
        $rules = ContractPaymentRules::forContract($contractId, (int) $row->retention_basis_points);
        $sees = CertificateMoneyAccess::seesAmounts($this->access, $account->id, $account->company_id, $contract);
        $data = ['contract_id' => $contract->id, 'has_payment_rules' => $rules !== null, 'sees_amounts' => $sees, 'contract_active' => $contract->state === 'Active'];
        if ($rules === null) {
            return ['status' => 'ok', 'data' => $data];
        }

        $mayApprove = ContractPaymentAuthority::mayApprove($this->access, $account, $contract);
        $payments = $this->payments($account, $contract, $sees);
        $advance = collect($payments)->firstWhere('kind', ContractPayments::ADVANCE);
        $needed = $rules->advanceBasisPoints > 0;
        $paidBefore = ($rules->start->advancePaidMinor ?? 0) > 0;
        $data['advance'] = [
            'status' => ! $needed ? ($paidBefore ? 'paid-before' : 'not-needed') : ($advance['status'] ?? 'waiting-approval'),
            'can_approve' => $needed && $advance === null && $mayApprove,
            'due' => $sees && $needed && $advance === null ? ContractPayments::advanceDue($contract->id) : null,
            'payment' => $advance,
        ];
        $data['retention'] = $this->retention($contract, $rules, $row, $payments, $sees, $mayApprove);
        $data['settlements'] = array_values(array_filter($payments, static fn (array $payment): bool => $payment['kind'] === ContractPayments::SETTLEMENT));
        if ($sees) {
            $unsettled = CertificateCalculation::unsettledMinor($contract->id);
            $data['currency'] = $row->currency === null ? null : (string) $row->currency;
            $data['position'] = $this->position($contract, $rules, $row);
            $data['unsettled_minor'] = $unsettled;
            $data['can_settle'] = $mayApprove && $unsettled > 0;
        }

        return ['status' => 'ok', 'data' => $data];
    }

    /**
     * Each part of the retention: where it stands, what is still missing, and what returning it comes to.
     *
     * @param  list<array<string,mixed>>  $payments
     * @return array<string,mixed>
     */
    private function retention(SiteContractSnapshot $contract, ContractPaymentRules $rules, object $row, array $payments, bool $sees, bool $mayApprove): array
    {
        $now = $this->retention->parts($rules, $contract->id);
        $parts = [];
        foreach (RetentionRelease::SEQUENCES as $name => $sequence) {
            $part = $now['parts'][$name];
            $payment = collect($payments)->first(static fn (array $payment): bool => $payment['kind'] === ContractPayments::RETENTION && $payment['sequence'] === $sequence);
            $parts[$name] = [
                'status' => $payment['status'] ?? ($part['state'] === 'open' ? 'waiting-approval' : $part['state']),
                'missing' => $part['missing'],
                'can_approve' => $part['state'] === 'open' && $mayApprove,
                'due' => $sees && $part['state'] === 'open' ? ContractPayments::retentionDue($rules, $part['amount_minor'], $row->currency) : null,
                'payment' => $payment,
            ];
        }

        return [
            'completed_on' => $now['standing']['completed_on'], 'period_ends_on' => $now['standing']['period_ends_on'],
            'open_defects' => $now['standing']['open_defects'], ...$parts,
        ];
    }

    /** What the approved certificates have taken so far. @return array<string,int|null> */
    private function position(SiteContractSnapshot $contract, ContractPaymentRules $rules, object $row): array
    {
        $latest = DB::table('payment_certificate_calculations')->where('contract_id', $contract->id)->orderByDesc('certificate_number')->value('calculation');
        $toDate = $latest === null ? null : json_decode((string) $latest, true, 32, JSON_THROW_ON_ERROR)['to_date'];
        $value = ContractDraftAdministration::contentDigest($row)['contract_value_minor'];
        $paid = $this->advance->paidMinor($contract->id);
        $recovered = ($rules->start->advanceRecoveredMinor ?? 0) + (int) ($toDate['recovery'] ?? 0);
        $retention = RetentionRelease::position($contract->id);

        return [
            'contract_value_minor' => $value,
            'advance_basis_points' => $rules->advanceBasisPoints, 'recovery_basis_points' => $rules->recoveryBasisPoints,
            'advance_paid_minor' => $paid, 'recovered_minor' => $recovered, 'left_to_recover_minor' => max(0, $paid - $recovered),
            'retention_basis_points' => $rules->retentionBasisPoints, 'completion_release_basis_points' => $rules->completionReleaseBasisPoints,
            'retention_held_minor' => $retention['held'], 'retention_returned_minor' => $retention['returned'],
            'retention_limit_minor' => $rules->retentionLimitBasisPoints === null ? null : Money::basisPointShareMinor($value, $rules->retentionLimitBasisPoints),
        ];
    }

    /** @return list<array<string,mixed>> */
    private function payments(object $account, SiteContractSnapshot $contract, bool $sees): array
    {
        $payables = DB::table('payment_contract_payables')->where('contract_id', $contract->id)->orderBy('approved_at')->orderBy('sequence')->get();
        if ($payables->isEmpty()) {
            return [];
        }
        $transfers = DB::table('payment_contract_transfers as transfer')
            ->leftJoin('payment_contract_receipts as receipt', 'receipt.transfer_id', '=', 'transfer.id')
            ->whereIn('transfer.payable_id', $payables->pluck('id'))->orderBy('transfer.verified_at')->orderBy('transfer.id')
            ->get(['transfer.*', 'receipt.received_at'])->groupBy('payable_id');
        $mayRecord = ContractPaymentAuthority::mayRecordTransfer($this->access, $account, $contract);
        $mayConfirm = ContractPaymentAuthority::mayConfirmReceipt($this->access, $account, $contract);

        return $payables->map(static function (object $payable) use ($transfers, $account, $sees, $mayRecord, $mayConfirm): array {
            $rows = $transfers->get($payable->id) ?? collect();
            $paid = (int) $rows->sum('amount_minor');
            $status = $paid >= (int) $payable->amount_minor ? 'paid' : ($paid > 0 ? 'part-paid' : 'approved');

            return [
                'id' => (string) $payable->id, 'kind' => (string) $payable->kind, 'sequence' => (int) $payable->sequence, 'status' => $status, 'approved_at' => self::time($payable->approved_at),
                'can_record_transfer' => $status !== 'paid' && $mayRecord && (string) $payable->approved_by_customer_account_id !== (string) $account->id,
                ...($sees ? [
                    'base_minor' => (int) $payable->base_minor, 'vat_minor' => (int) $payable->vat_minor,
                    'deductions' => json_decode((string) $payable->deductions, true, 16, JSON_THROW_ON_ERROR),
                    'amount_minor' => (int) $payable->amount_minor, 'paid_minor' => $paid,
                    'reason' => $payable->reason === null ? null : (string) $payable->reason,
                    'guarantee_file_version_id' => $payable->guarantee_file_version_id === null ? null : (string) $payable->guarantee_file_version_id,
                ] : []),
                'transfers' => $rows->map(static fn (object $transfer): array => [
                    'id' => (string) $transfer->id, 'transferred_at' => self::time($transfer->transferred_at), 'verified_at' => self::time($transfer->verified_at),
                    'received_at' => $transfer->received_at === null ? null : self::time($transfer->received_at),
                    'can_confirm_receipt' => $transfer->received_at === null && $mayConfirm && (string) $transfer->verifying_customer_account_id !== (string) $account->id,
                    ...($sees ? [
                        'amount_minor' => (int) $transfer->amount_minor, 'transfer_reference' => (string) $transfer->transfer_reference,
                        'evidence_file_version_ids' => json_decode((string) $transfer->evidence_file_version_ids, true, 4, JSON_THROW_ON_ERROR),
                    ] : []),
                ])->values()->all(),
            ];
        })->values()->all();
    }

    private static function time(mixed $value): string
    {
        return CarbonImmutable::parse((string) $value, 'UTC')->toIso8601ZuluString();
    }
}
