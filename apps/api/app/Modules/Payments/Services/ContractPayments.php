<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Payments of a contract that are not certificates (spec 363, sections 6 and 9): the Owner approves the advance, a return of
 * retention, or a settlement of what was left of a certificate; Owner Finance records the verified bank transfer; the Contractor Director confirms receipt.
 * Every command holds the contract row, so two people cannot pay the same money twice.
 */
final readonly class ContractPayments
{
    public const ADVANCE = 'advance';

    public const SETTLEMENT = 'settlement';

    public const RETENTION = 'retention';

    public const RECORD_TYPE = 'contract-payment';

    public const GUARANTEE_KIND = 'advance-guarantee';

    public const TRANSFER_KIND = 'contract-payment-transfer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $files,
        private RetentionRelease $retention,
        private PaymentStepNotices $notices,
    ) {}

    /** What the advance of this contract comes to, or null when its rules give none. @return array<string,mixed>|null */
    public static function advanceDue(string $contractId): ?array
    {
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        $rules = $contract === null ? null : ContractPaymentRules::forContract($contractId, (int) $contract->retention_basis_points);
        if ($rules === null || $rules->advanceBasisPoints === 0) {
            return null;
        }

        return self::due($rules, CertificateMoney::advance($rules, ContractDraftAdministration::contentDigest($contract)['contract_value_minor']), $contract->currency);
    }

    /** What returning this much retention comes to, with the VAT and deductions the certificates left out. @return array<string,mixed> */
    public static function retentionDue(ContractPaymentRules $rules, int $amountMinor, ?string $currency): array
    {
        return self::due($rules, CertificateMoney::retentionRelease($rules, $amountMinor), $currency);
    }

    /** @param array{amount:int,vat:int,deductions:list<int>,to_pay:int} $money @return array<string,mixed> */
    private static function due(ContractPaymentRules $rules, array $money, ?string $currency): array
    {
        $deductions = [];
        foreach ($rules->deductions as $index => $line) {
            $deductions[] = ['name_en' => $line['name_en'], 'name_ar' => $line['name_ar'], 'basis_points' => $line['basis_points'], 'minor' => $money['deductions'][$index]];
        }

        return [
            'base_minor' => $money['amount'], 'vat_minor' => $money['vat'], 'deductions' => $deductions, 'to_pay_minor' => $money['to_pay'],
            'currency' => $currency,
        ];
    }

    /** @param array{command_id:string,expected_to_pay_minor:int,guarantee_file_version_id:?string} $input @return array{status:string,id?:string} */
    public function approveAdvance(User $user, string $contractId, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract) use ($input): array {
            if (! ContractPaymentAuthority::mayApprove($this->access, $account, $contract)) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, self::ADVANCE, $input);
            $replay = $this->replay('payment_contract_payables', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $due = self::advanceDue($contract->id);
            if ($due === null) {
                return ['status' => 'no-advance'];
            }
            if (DB::table('payment_contract_payables')->where('contract_id', $contract->id)->where('kind', self::ADVANCE)->lockForUpdate()->exists()) {
                return ['status' => 'already-approved'];
            }
            if ($due['currency'] === null) {
                return ['status' => 'currency-missing'];
            }
            if ($due['to_pay_minor'] !== $input['expected_to_pay_minor']) {
                return ['status' => 'calculation-changed'];
            }
            $guarantee = $input['guarantee_file_version_id'];
            if ($guarantee !== null && ! $this->isFileOfContract($guarantee, $contract, self::GUARANTEE_KIND)) {
                return ['status' => 'file-unavailable'];
            }

            return $this->createPayable($account, $contract, self::ADVANCE, 1, $due['currency'], [
                'base_minor' => $due['base_minor'], 'vat_minor' => $due['vat_minor'], 'deductions' => $due['deductions'], 'amount_minor' => $due['to_pay_minor'],
                'reason' => null, 'guarantee_file_version_id' => $guarantee,
            ], $input['command_id'], $fingerprint);
        });
    }

    /** @param array{command_id:string,part:string,expected_to_pay_minor:int} $input @return array{status:string,id?:string} */
    public function approveRetention(User $user, string $contractId, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract) use ($input): array {
            if (! ContractPaymentAuthority::mayApprove($this->access, $account, $contract)) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, self::RETENTION, $input);
            $replay = $this->replay('payment_contract_payables', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $row = DB::table('contracts')->where('id', $contract->id)->first(['currency', 'retention_basis_points']);
            $rules = ContractPaymentRules::forContract($contract->id, (int) $row->retention_basis_points);
            if ($rules === null) {
                return ['status' => 'retention-not-open'];
            }
            $part = $this->retention->parts($rules, $contract->id)['parts'][$input['part']];
            if ($part['state'] !== 'open') {
                return ['status' => match ($part['state']) {
                    'approved' => 'already-approved', 'nothing-held' => 'nothing-held', default => 'retention-not-open',
                }];
            }
            if ($row->currency === null) {
                return ['status' => 'currency-missing'];
            }
            $due = self::retentionDue($rules, $part['amount_minor'], (string) $row->currency);
            if ($due['to_pay_minor'] !== $input['expected_to_pay_minor']) {
                return ['status' => 'calculation-changed'];
            }

            return $this->createPayable($account, $contract, self::RETENTION, RetentionRelease::SEQUENCES[$input['part']], $due['currency'], [
                'base_minor' => $due['base_minor'], 'vat_minor' => $due['vat_minor'], 'deductions' => $due['deductions'], 'amount_minor' => $due['to_pay_minor'],
                'reason' => null, 'guarantee_file_version_id' => null,
            ], $input['command_id'], $fingerprint);
        });
    }

    /**
     * Pays all or part of what is "not settled". It is already after VAT and deductions, so nothing more is added or taken.
     *
     * @param  array{command_id:string,amount_minor:int,reason:string,expected_unsettled_minor:int}  $input
     * @return array{status:string,id?:string}
     */
    public function approveSettlement(User $user, string $contractId, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract) use ($input): array {
            if (! ContractPaymentAuthority::mayApprove($this->access, $account, $contract)) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, self::SETTLEMENT, $input);
            $replay = $this->replay('payment_contract_payables', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $unsettled = CertificateCalculation::unsettledMinor($contract->id);
            if ($unsettled !== $input['expected_unsettled_minor']) {
                return ['status' => 'calculation-changed'];
            }
            if ($input['amount_minor'] > $unsettled) {
                return ['status' => 'more-than-unsettled'];
            }
            $currency = DB::table('contracts')->where('id', $contract->id)->value('currency');
            if ($currency === null) {
                return ['status' => 'currency-missing'];
            }
            $sequence = 1 + (int) DB::table('payment_contract_payables')->where('contract_id', $contract->id)->where('kind', self::SETTLEMENT)->lockForUpdate()->max('sequence');

            return $this->createPayable($account, $contract, self::SETTLEMENT, $sequence, (string) $currency, [
                'base_minor' => $input['amount_minor'], 'vat_minor' => 0, 'deductions' => [], 'amount_minor' => $input['amount_minor'],
                'reason' => $input['reason'], 'guarantee_file_version_id' => null,
            ], $input['command_id'], $fingerprint);
        });
    }

    /**
     * @param  array{command_id:string,transfer_reference:string,amount_minor:int,transferred_at:string,evidence_file_version_ids:list<string>}  $input
     * @return array{status:string,id?:string}
     */
    public function recordTransfer(User $user, string $contractId, string $payableId, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract) use ($payableId, $input): array {
            if (! ContractPaymentAuthority::mayRecordTransfer($this->access, $account, $contract)) {
                return ['status' => 'denied'];
            }
            $payable = DB::table('payment_contract_payables')->where('id', $payableId)->where('contract_id', $contract->id)->lockForUpdate()->first();
            if ($payable === null) {
                return ['status' => 'not-found'];
            }
            if ((string) $payable->approved_by_customer_account_id === (string) $account->id) {
                return ['status' => 'duty-separation'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, $payableId, $input);
            $replay = $this->replay('payment_contract_transfers', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            foreach ($input['evidence_file_version_ids'] as $fileVersionId) {
                if (! $this->isFileOfContract($fileVersionId, $contract, self::TRANSFER_KIND)) {
                    return ['status' => 'file-unavailable'];
                }
            }
            $transfers = DB::table('payment_contract_transfers')->where('payable_id', $payableId)->lockForUpdate()->get(['amount_minor', 'transfer_reference']);
            if ($transfers->contains(static fn (object $row): bool => strcasecmp((string) $row->transfer_reference, $input['transfer_reference']) === 0)) {
                return ['status' => 'duplicate-transfer'];
            }
            if ((int) $transfers->sum('amount_minor') + $input['amount_minor'] > (int) $payable->amount_minor) {
                return ['status' => 'amount-exceeds-balance'];
            }
            $id = (string) Str::uuid();
            $at = now();
            DB::table('payment_contract_transfers')->insert([
                'id' => $id, 'payable_id' => $payableId, 'transfer_reference' => $input['transfer_reference'], 'amount_minor' => $input['amount_minor'],
                'transferred_at' => CarbonImmutable::parse($input['transferred_at'])->utc(), 'evidence_file_version_ids' => json_encode($input['evidence_file_version_ids'], JSON_THROW_ON_ERROR),
                'verifying_customer_account_id' => $account->id, 'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'verified_at' => $at, 'created_at' => $at,
            ]);
            $step = $this->audit($account, $contract, 'payments.contract.payment.transfer', $payableId, ['transferId' => $id, 'amountMinor' => $input['amount_minor'], 'transferReference' => $input['transfer_reference']]);
            $this->notices->send(ContractPaymentStepNoticeResolver::SOURCE_TYPE, $step, $contract, (string) $account->id, ['payment.receipt.confirm']);

            return ['status' => 'saved', 'id' => $id];
        });
    }

    /** @return array{status:string,id?:string} */
    public function confirmReceipt(User $user, string $contractId, string $transferId, string $commandId): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract) use ($transferId, $commandId): array {
            if (! ContractPaymentAuthority::mayConfirmReceipt($this->access, $account, $contract)) {
                return ['status' => 'denied'];
            }
            $transfer = DB::table('payment_contract_transfers as transfer')
                ->join('payment_contract_payables as payable', 'payable.id', '=', 'transfer.payable_id')
                ->where('transfer.id', $transferId)->where('payable.contract_id', $contract->id)
                ->first(['transfer.id', 'transfer.payable_id', 'transfer.verifying_customer_account_id', 'payable.approved_by_customer_account_id']);
            if ($transfer === null) {
                return ['status' => 'not-found'];
            }
            if ((string) $transfer->verifying_customer_account_id === (string) $account->id) {
                return ['status' => 'duty-separation'];
            }
            $prior = DB::table('payment_contract_receipts')->where('transfer_id', $transferId)->lockForUpdate()->first();
            if ($prior !== null) {
                return (string) $prior->command_id === $commandId && (string) $prior->receipt_customer_account_id === (string) $account->id
                    ? ['status' => 'replayed', 'id' => (string) $prior->id] : ['status' => 'already-received'];
            }
            if (DB::table('payment_contract_receipts')->where('command_id', $commandId)->exists()) {
                return ['status' => 'retry-conflict'];
            }
            $id = (string) Str::uuid();
            $at = now();
            DB::table('payment_contract_receipts')->insert(['id' => $id, 'transfer_id' => $transferId, 'receipt_customer_account_id' => $account->id, 'command_id' => $commandId, 'received_at' => $at, 'created_at' => $at]);
            $step = $this->audit($account, $contract, 'payments.contract.payment.receipt', (string) $transfer->payable_id, ['transferId' => $transferId, 'receiptId' => $id]);
            $this->notices->send(ContractPaymentStepNoticeResolver::SOURCE_TYPE, $step, $contract, (string) $account->id, [], [(string) $transfer->verifying_customer_account_id, (string) $transfer->approved_by_customer_account_id]);

            return ['status' => 'saved', 'id' => $id];
        });
    }

    /**
     * Runs a command while holding the contract row, so what it checked is still true when it saves. The row is taken
     * before anything else is read: MySQL shows a transaction the data of its first plain read, and one made before waiting
     * for the row would hide what the person ahead has just saved.
     *
     * @param  Closure(object, SiteContractSnapshot): array{status:string,id?:string}  $command
     * @return array{status:string,id?:string}
     */
    private function locked(User $user, string $contractId, Closure $command): array
    {
        return DB::transaction(function () use ($user, $contractId, $command): array {
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            $account = $this->authority->customerAccountFor($user);
            if ($account === null || $contract === null) {
                return ['status' => 'not-found'];
            }

            return $command($account, $contract);
        }, 3);
    }

    /** @param array<string,mixed> $money @return array{status:string,id:string} */
    private function createPayable(object $account, SiteContractSnapshot $contract, string $kind, int $sequence, string $currency, array $money, string $commandId, string $fingerprint): array
    {
        $id = (string) Str::uuid();
        $at = now();
        DB::table('payment_contract_payables')->insert([
            'id' => $id, 'contract_id' => $contract->id, 'project_id' => $contract->projectId, 'kind' => $kind, 'sequence' => $sequence,
            'rules_version' => (int) DB::table('contract_payment_rules')->where('contract_id', $contract->id)->max('rules_version'), 'currency' => $currency,
            ...$money, 'deductions' => json_encode($money['deductions'], JSON_THROW_ON_ERROR),
            'approved_by_customer_account_id' => $account->id, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'approved_at' => $at, 'created_at' => $at,
        ]);
        $step = $this->audit($account, $contract, 'payments.contract.'.$kind.'.approve', $id, ['amountMinor' => $money['amount_minor'], 'currency' => $currency]);
        $this->notices->send(ContractPaymentStepNoticeResolver::SOURCE_TYPE, $step, $contract, (string) $account->id, ['payment.installment.verify', 'payment.receipt.confirm']);

        return ['status' => 'saved', 'id' => $id];
    }

    private function isFileOfContract(string $fileVersionId, SiteContractSnapshot $contract, string $kind): bool
    {
        $file = $this->files->findOriginalVersionForContractScope($fileVersionId, $contract->projectId, $contract->id);

        return $file !== null && $file->evidenceKind === $kind
            && ($file->evidenceRef['owningBusinessVersion']['recordType'] ?? null) === self::RECORD_TYPE;
    }

    /** The same command sent twice is saved once; the same id with other facts is refused. @return array{status:string,id?:string}|null */
    private function replay(string $table, string $commandId, string $fingerprint): ?array
    {
        $prior = DB::table($table)->where('command_id', $commandId)->lockForUpdate()->first(['id', 'command_fingerprint']);
        if ($prior === null) {
            return null;
        }

        return hash_equals((string) $prior->command_fingerprint, $fingerprint) ? ['status' => 'replayed', 'id' => (string) $prior->id] : ['status' => 'retry-conflict'];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(object $account, string $contractId, string $target, array $input): string
    {
        ksort($input);

        return hash('sha256', json_encode([(string) $account->id, $contractId, $target, $input], JSON_THROW_ON_ERROR));
    }

    /** @param array<string,mixed> $metadata @return string the id of this step */
    private function audit(object $account, SiteContractSnapshot $contract, string $action, string $recordId, array $metadata): string
    {
        $id = (string) Str::uuid();
        $at = now();
        DB::table('payment_contract_audits')->insert([
            'id' => $id, 'action' => $action, 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id,
            'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $recordId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
        ]);

        return $id;
    }
}
