<?php

namespace App\Modules\Accounting;

use App\Models\User;
use App\Modules\Contracts\DTOs\PaymentRulesStart;
use App\Modules\Payments\Services\ContractPayments;
use App\Modules\Payments\Services\IpcMoneyPreview;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Part 3 of spec 370: what clients owe. Certificates approved in the app are read from the payment records each time and
 * never copied until a monthly file is made; certificates of clients outside the app are typed by the Accountant.
 * A contract with payment rules (spec 363) has a saved calculation for each certificate, and the advance, the retention
 * given back and settlements as payments of their own.
 */
final readonly class MoneyDue
{
    /** Entries that come from the payment records and are written only when a file is made. */
    private const APP_KINDS = ['certificate', 'certificate-receipt', 'advance', 'retention-return', 'settlement'];

    private const PARTS = ['workMinor', 'vatMinor', 'retentionMinor', 'advanceMinor', 'deductionMinor'];

    public function __construct(private AccountingDesk $desk, private AccountingPlaces $places, private AccountingEntries $entries) {}

    /** @return array<string,mixed> */
    public function index(User $user): array
    {
        $viewer = $this->desk->viewer($user);
        if ($viewer === null || ! $viewer->seesAnyMoney()) {
            return ['status' => 'inaccessible'];
        }
        if ($this->desk->settings($viewer->companyId) === null) {
            return ['status' => 'notStarted'];
        }
        $places = $this->places->visible($viewer);
        $certificates = $this->certificates($viewer->companyId, array_keys($places));
        $payments = $this->contractPayments($viewer->companyId, array_keys($places));
        $starts = $this->starts(array_keys($places));

        return ['status' => 'ready', 'result' => [
            'today' => AccountingInput::today(), 'places' => array_values($places), 'canEnter' => $viewer->isAccountant,
            'certificates' => array_map(static fn (array $one): array => array_diff_key($one, ['receipts' => true]), $certificates),
            'payments' => array_map(static fn (array $one): array => array_diff_key($one, ['receipts' => true]), $payments),
            'dueMinor' => array_sum(array_column($certificates, 'leftMinor')) + array_sum(array_column($payments, 'leftMinor')),
            'retentionMinor' => self::sinceStart($certificates, $starts, 'retentionMinor')
                + array_sum(array_map(static fn (PaymentRulesStart $start): int => $start->retentionHeldMinor, $starts)) - self::baseOf($payments, ContractPayments::RETENTION),
            // What the certificates came to, less what the owner approved and has settled since.
            'unsettledMinor' => array_sum(array_column($certificates, 'unsettledMinor')) - self::baseOf($payments, ContractPayments::SETTLEMENT),
            'waitingForSplit' => count(array_filter($certificates, static fn (array $one): bool => $one['split'] === null)),
        ]];
    }

    /**
     * The parts of a certificate the app could not work out. They must add up to the approved amount.
     *
     * @return array<string,mixed>
     */
    public function split(User $user, string $claimId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($claimId, $input): array {
            if (! $viewer->isAccountant) {
                return ['status' => $viewer->seesAnyMoney() ? 'denied' : 'inaccessible'];
            }
            $found = array_values(array_filter($this->inApp($viewer->companyId, null), static fn (array $one): bool => $one['id'] === $claimId));
            if ($found === []) {
                return ['status' => 'inaccessible'];
            }
            $parts = $this->parts($input, ['recordVersion']);
            if ($parts === null) {
                return ['status' => 'invalid'];
            }
            if ($this->total($parts) !== $found[0]['approvedMinor']) {
                return ['status' => 'doesNotAddUp'];
            }
            if (in_array($found[0]['splitSource'], ['calculated', 'certificate'], true) || DB::table('accounting_entries')->where('company_id', $viewer->companyId)->where('source_key', 'certificate:'.$claimId)->exists()) {
                return ['status' => 'locked'];
            }
            $version = (int) (DB::table('accounting_certificate_splits')->where('claim_id', $claimId)->value('record_version') ?? 0);
            if ($input['recordVersion'] !== $version) {
                return ['status' => 'conflict'];
            }
            DB::table('accounting_certificate_splits')->updateOrInsert(['claim_id' => $claimId], $this->columns($parts) + [
                'company_id' => $viewer->companyId, 'record_version' => $version + 1, 'updated_by_account_id' => $viewer->accountId, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $this->desk->record($viewer, 'certificate', $claimId, 'split');

            return AccountingDesk::saved($claimId, $version + 1);
        });
    }

    /**
     * A certificate of a client outside the app.
     *
     * @return array<string,mixed>
     */
    public function addOutside(User $user, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($input): array {
            if (! $viewer->isAccountant) {
                return ['status' => 'denied'];
            }
            $parts = $this->parts($input, ['id', 'placeId', 'number', 'approvedOn', 'dueDate']);
            if ($parts === null || ! AccountingInput::uuid($input['id']) || ! AccountingInput::uuid($input['placeId'])) {
                return ['status' => 'invalid'];
            }
            $place = DB::table('accounting_outside_projects')->where('id', $input['placeId'])->where('company_id', $viewer->companyId)->where('is_active', true)->first();
            $number = AccountingInput::text($input['number'], 60);
            $approvedOn = AccountingInput::pastDate($input['approvedOn']);
            $dueDate = $input['dueDate'] === null ? null : AccountingInput::date($input['dueDate']);
            $approved = $this->total($parts);
            if ($place === null || ! is_string($number) || $approvedOn === null || ($input['dueDate'] !== null && ($dueDate === null || $dueDate < $approvedOn)) || $approved < 1) {
                return ['status' => 'invalid'];
            }
            $before = DB::table('accounting_outside_certificates')->where('id', $input['id'])->first();
            if ($before !== null) {
                return $before->company_id === $viewer->companyId && (int) $before->approved_minor === $approved ? AccountingDesk::saved($input['id'], 1) : ['status' => 'conflict'];
            }
            foreach (DB::table('accounting_outside_certificates')->where('place_id', $place->id)->whereNull('cancelled_at')->pluck('certificate_number') as $taken) {
                if (AccountingInput::key((string) $taken) === AccountingInput::key($number)) {
                    return ['status' => 'duplicateCertificate'];
                }
            }
            DB::table('accounting_outside_certificates')->insert($this->columns($parts) + ['id' => $input['id'], 'company_id' => $viewer->companyId, 'place_id' => $place->id,
                'certificate_number' => $number, 'approved_on' => $approvedOn, 'due_date' => $dueDate, 'approved_minor' => $approved, 'entered_by_account_id' => $viewer->accountId,
                'created_at' => now(), 'updated_at' => now()]);
            $this->entries->write($viewer->companyId, $this->certificateEntry($this->entries->accounts($viewer->companyId), (string) $place->id, $approvedOn, 'outside-certificate:'.$input['id'], $number, $place->client_name, $approved, $parts) ?? throw new LogicException('A certificate with an amount has an entry.'));
            $this->desk->record($viewer, 'certificate', $input['id'], 'entered');

            return AccountingDesk::saved($input['id'], 1);
        });
    }

    /** @return array<string,mixed> */
    public function receiveOutside(User $user, string $certificateId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($certificateId, $input): array {
            $certificate = $viewer->isAccountant ? $this->outsideCertificate($viewer, $certificateId) : null;
            if ($certificate === null) {
                return ['status' => $viewer->seesAnyMoney() && ! $viewer->isAccountant ? 'denied' : 'inaccessible'];
            }
            $reference = AccountingInput::has($input, ['id', 'receivedOn', 'amountMinor', 'reference']) ? AccountingInput::text($input['reference'], 80) : false;
            $receivedOn = $reference === false ? null : AccountingInput::pastDate($input['receivedOn']);
            if ($reference === false || $receivedOn === null || ! AccountingInput::uuid($input['id']) || ! AccountingInput::minor($input['amountMinor'], 1)) {
                return ['status' => 'invalid'];
            }
            $before = DB::table('accounting_outside_receipts')->where('id', $input['id'])->first();
            if ($before !== null) {
                return $before->certificate_id === $certificate->id && (int) $before->amount_minor === $input['amountMinor'] ? AccountingDesk::saved($input['id'], 1) : ['status' => 'conflict'];
            }
            if ($certificate->cancelled_at !== null) {
                return ['status' => 'wrongState'];
            }
            if ($input['amountMinor'] > (int) $certificate->approved_minor - (int) DB::table('accounting_outside_receipts')->where('certificate_id', $certificate->id)->sum('amount_minor')) {
                return ['status' => 'tooMuch'];
            }
            DB::table('accounting_outside_receipts')->insert(['id' => $input['id'], 'certificate_id' => $certificate->id, 'company_id' => $viewer->companyId, 'received_on' => $receivedOn,
                'amount_minor' => $input['amountMinor'], 'reference' => $reference, 'entered_by_account_id' => $viewer->accountId, 'created_at' => now(), 'updated_at' => now()]);
            $client = DB::table('accounting_outside_projects')->where('id', $certificate->place_id)->value('client_name');
            $this->entries->write($viewer->companyId, $this->receiptEntry($this->entries->accounts($viewer->companyId), (string) $certificate->place_id, $receivedOn, 'outside-receipt:'.$input['id'],
                $reference ?? $certificate->certificate_number, $client, $input['amountMinor']));
            $this->desk->record($viewer, 'certificate', (string) $certificate->id, 'received');

            return AccountingDesk::saved($input['id'], 1);
        });
    }

    /** @return array<string,mixed> */
    public function cancelOutside(User $user, string $certificateId, mixed $input): array
    {
        return $this->desk->command($user, function (AccountingViewer $viewer) use ($certificateId, $input): array {
            $certificate = $viewer->isAccountant ? $this->outsideCertificate($viewer, $certificateId) : null;
            if ($certificate === null) {
                return ['status' => $viewer->seesAnyMoney() && ! $viewer->isAccountant ? 'denied' : 'inaccessible'];
            }
            $reason = AccountingInput::has($input, ['reason']) ? AccountingInput::text($input['reason'], 300) : false;
            if (! is_string($reason)) {
                return ['status' => $reason === null ? 'reasonNeeded' : 'invalid'];
            }
            if ($certificate->cancelled_at !== null) {
                return ['status' => 'wrongState'];
            }
            if (DB::table('accounting_outside_receipts')->where('certificate_id', $certificate->id)->exists()) {
                return ['status' => 'hasPayments'];
            }
            DB::table('accounting_outside_certificates')->where('id', $certificate->id)->update(['cancelled_at' => now(), 'cancel_reason' => $reason, 'updated_at' => now()]);
            $this->entries->reverse($viewer->companyId, 'outside-certificate:'.$certificate->id);
            $this->desk->record($viewer, 'certificate', (string) $certificate->id, 'cancelled', $reason);

            return AccountingDesk::saved((string) $certificate->id, 2);
        });
    }

    /**
     * Certificates of the given places, oldest first.
     *
     * @param  list<string>  $placeIds
     * @return list<array<string,mixed>>
     */
    public function certificates(string $companyId, array $placeIds): array
    {
        return $placeIds === [] ? [] : [...$this->inApp($companyId, $placeIds), ...$this->outside($companyId, $placeIds)];
    }

    /**
     * The value of work done on each place, null when a certificate's parts are not known. On a contract that got its
     * payment rules after it was signed, the starting figures already hold the work of the certificates before them.
     *
     * @param  list<string>  $placeIds
     * @return array<string,?int>
     */
    public function workDone(string $companyId, array $placeIds): array
    {
        $starts = $this->starts($placeIds);
        $work = [];
        $all = $this->certificates($companyId, $placeIds);
        foreach ($placeIds as $placeId) {
            $mine = array_values(array_filter($all, static fn (array $one): bool => $one['placeId'] === $placeId && self::countsWith($one, $starts)));
            $work[$placeId] = in_array(null, array_column($mine, 'split'), true) ? null
                : ($starts[$placeId]->workMinor ?? 0) + array_sum(array_map(static fn (array $one): int => $one['split']['workMinor'], $mine));
        }

        return $work;
    }

    /**
     * Money of clients that reached the bank, from the payment records: what the company's own entries will hold once the
     * month's file is made.
     *
     * @return list<array{key:string,placeId:string,on:string,kind:string,reference:?string,party:?string,amountMinor:int}>
     */
    public function bankReceipts(string $companyId): array
    {
        $found = [];
        foreach ([...$this->inApp($companyId, null), ...$this->contractPayments($companyId, null)] as $one) {
            foreach ($one['receipts'] as $receipt) {
                $found[] = ['key' => 'receipt:'.$receipt['id'], 'placeId' => $one['placeId'], 'on' => $receipt['on'], 'kind' => 'certificate-receipt', 'reference' => $receipt['reference'],
                    'party' => $one['client'], 'amountMinor' => $receipt['amountMinor']];
            }
        }

        return $found;
    }

    /**
     * Entries of certificates and contract payments approved in the app that no file holds yet. They are written only when a file is made.
     *
     * @return list<array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}>
     */
    public function unsentEntries(string $companyId, string $from, string $until): array
    {
        $accounts = $this->entries->accounts($companyId);
        $sent = DB::table('accounting_entries')->where('company_id', $companyId)->whereIn('kind', self::APP_KINDS)->pluck('source_key')->flip();
        $entries = [];
        foreach ($this->inApp($companyId, null) as $one) {
            $key = 'certificate:'.$one['id'];
            if ($one['split'] !== null && ! isset($sent[$key]) && $one['approvedOn'] >= $from && $one['approvedOn'] <= $until) {
                $entries[] = $this->certificateEntry($accounts, $one['placeId'], $one['approvedOn'], $key, $one['number'], $one['client'], $one['approvedMinor'], $one['split'], $one['unsettledMinor']);
            }
        }
        foreach ($this->contractPayments($companyId, null) as $one) {
            $key = 'contract-payment:'.$one['id'];
            if (! isset($sent[$key]) && $one['approvedOn'] >= $from && $one['approvedOn'] <= $until) {
                $entries[] = $this->contractPaymentEntry($accounts, $key, $one);
            }
        }
        foreach ($this->bankReceipts($companyId) as $receipt) {
            if (! isset($sent[$receipt['key']]) && $receipt['on'] >= $from && $receipt['on'] <= $until) {
                $entries[] = $this->receiptEntry($accounts, $receipt['placeId'], $receipt['on'], $receipt['key'], $receipt['reference'], $receipt['party'], $receipt['amountMinor']);
            }
        }

        return array_values(array_filter($entries));
    }

    /** Certificates approved in the given days whose parts are not known yet. */
    public function unsplit(string $companyId, string $from, string $until): int
    {
        return count(array_filter($this->inApp($companyId, null), static fn (array $one): bool => $one['split'] === null && $one['approvedOn'] >= $from && $one['approvedOn'] <= $until));
    }

    /**
     * @param  list<string>|null  $contractIds  null for every contract of the company
     * @return list<array<string,mixed>>
     */
    private function inApp(string $companyId, ?array $contractIds): array
    {
        $rows = DB::table('payment_ipc_claim_approved_payables as payable')->join('payment_ipc_claims as claim', 'claim.id', '=', 'payable.claim_id')
            ->join('contracts', 'contracts.id', '=', 'claim.contract_id')->leftJoin('companies as owner', 'owner.id', '=', 'contracts.owner_company_id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->leftJoin('payment_certificate_calculations as saved', 'saved.claim_id', '=', 'claim.id')
            ->where('claim.contractor_company_id', $companyId)->where('contracts.awarded_company_id', $companyId)->where('payable.currency', AccountingPlaces::CURRENCY)
            ->orderBy('payable.approved_at')->orderBy('payable.id')
            ->get(['claim.id', 'claim.contract_id', 'payable.amount_minor', 'payable.approved_at', 'owner.label as client', 're.created_at as certified_at', 'contracts.payment_period_days', 'contracts.retention_basis_points',
                'saved.certificate_number', 'saved.calculated_minor', 'saved.calculation']);
        $ids = $rows->pluck('id')->all();
        $splits = DB::table('accounting_certificate_splits')->where('company_id', $companyId)->get()->keyBy('claim_id');
        $lines = $ids === [] ? collect() : DB::table('payment_ipc_claim_lines as line')->leftJoin('payment_ipc_claim_qs_line_decisions as qs', 'qs.claim_line_id', '=', 'line.id')
            ->leftJoin('contract_work_items as item', 'item.id', '=', 'line.contract_work_item_id')->whereIn('line.claim_id', $ids)
            ->get(['line.claim_id', 'line.contract_work_item_id', 'line.claimed_quantity', 'qs.certified_quantity', 'item.unit_rate_minor'])->groupBy('claim_id');
        $transfers = $ids === [] ? collect() : DB::table('payment_ipc_claim_installments as transfer')->leftJoin('payment_ipc_claim_receipts as receipt', 'receipt.installment_id', '=', 'transfer.id')
            ->whereIn('transfer.claim_id', $ids)->orderBy('transfer.transferred_at')
            ->get(['transfer.claim_id', 'transfer.amount_minor', 'transfer.transfer_reference', 'receipt.id as receipt_id', 'receipt.received_at'])->groupBy('claim_id');
        $certificates = [];
        foreach ($rows as $row) {
            $contractId = (string) $row->contract_id;
            if ($contractIds !== null && ! in_array($contractId, $contractIds, true)) {
                continue;
            }
            $approved = (int) $row->amount_minor;
            // With payment rules, the certificate itself says every part.
            $stored = $row->calculation === null ? null : self::storedParts((string) $row->calculation);
            $sum = IpcMoneyPreview::calculate($lines->get($row->id, collect())->map(static fn (object $line): array => [
                'work_item_id' => (string) $line->contract_work_item_id, 'quantity' => (string) ($line->certified_quantity ?? $line->claimed_quantity),
                'unit_rate_minor' => $line->unit_rate_minor === null ? null : (int) $line->unit_rate_minor,
            ])->values()->all(), AccountingPlaces::CURRENCY, (int) $row->retention_basis_points);
            $saved = $splits->get($row->id);
            // Work less retention is the whole story only when it gives exactly what the owner approved.
            $calculated = $saved === null && $sum['complete'] && $sum['net_minor'] === $approved
                ? ['workMinor' => $sum['gross_minor'], 'vatMinor' => 0, 'retentionMinor' => $sum['retention_minor'], 'advanceMinor' => 0, 'deductionMinor' => 0] : null;
            $moved = $transfers->get($row->id, collect());
            $received = (int) $moved->whereNotNull('receipt_id')->sum('amount_minor');
            $certificates[] = [
                'id' => (string) $row->id, 'source' => 'app', 'placeId' => $contractId, 'number' => $row->certificate_number === null ? null : (string) $row->certificate_number, 'client' => $row->client, 'approvedOn' => AccountingInput::day($row->approved_at),
                'dueDate' => IpcMoneyPreview::dueDate($row->certified_at === null ? null : (string) $row->certified_at, $row->payment_period_days === null ? null : (int) $row->payment_period_days),
                'approvedMinor' => $approved, 'receivedMinor' => $received, 'toConfirmMinor' => (int) $moved->whereNull('receipt_id')->sum('amount_minor'), 'leftMinor' => $approved - $received,
                'unsettledMinor' => $stored === null ? 0 : (int) $row->calculated_minor - $approved, 'split' => $stored ?? ($saved === null ? $calculated : $this->fromColumns($saved)),
                'splitSource' => match (true) {
                    $stored !== null => 'certificate', $saved !== null => 'accountant', $calculated !== null => 'calculated', default => null,
                },
                'splitVersion' => (int) ($saved->record_version ?? 0), 'cancelled' => false,
                'receipts' => self::receipts($moved),
            ];
        }

        return $certificates;
    }

    /**
     * The advance, retention given back and settlements the owner approved (spec 363, sections 6 and 9).
     *
     * @param  list<string>|null  $contractIds  null for every contract of the company
     * @return list<array<string,mixed>>
     */
    private function contractPayments(string $companyId, ?array $contractIds): array
    {
        $rows = DB::table('payment_contract_payables as payable')->join('contracts', 'contracts.id', '=', 'payable.contract_id')->leftJoin('companies as owner', 'owner.id', '=', 'contracts.owner_company_id')
            ->where('contracts.awarded_company_id', $companyId)->where('payable.currency', AccountingPlaces::CURRENCY)->when($contractIds !== null, fn ($query) => $query->whereIn('contracts.id', $contractIds))
            ->orderBy('payable.approved_at')->orderBy('payable.id')->get(['payable.*', 'owner.label as client']);
        $transfers = $rows->isEmpty() ? collect() : DB::table('payment_contract_transfers as transfer')->leftJoin('payment_contract_receipts as receipt', 'receipt.transfer_id', '=', 'transfer.id')
            ->whereIn('transfer.payable_id', $rows->pluck('id'))->orderBy('transfer.transferred_at')->orderBy('transfer.id')
            ->get(['transfer.payable_id', 'transfer.amount_minor', 'transfer.transfer_reference', 'receipt.id as receipt_id', 'receipt.received_at'])->groupBy('payable_id');

        return $rows->map(static function (object $row) use ($transfers): array {
            $moved = $transfers->get($row->id, collect());
            $received = (int) $moved->whereNotNull('receipt_id')->sum('amount_minor');

            return [
                'id' => (string) $row->id, 'kind' => $row->kind, 'placeId' => (string) $row->contract_id, 'client' => $row->client, 'approvedOn' => AccountingInput::day($row->approved_at),
                'baseMinor' => (int) $row->base_minor, 'vatMinor' => (int) $row->vat_minor, 'deductionMinor' => (int) array_sum(array_column(json_decode((string) $row->deductions, true, 16, JSON_THROW_ON_ERROR), 'minor')),
                'approvedMinor' => (int) $row->amount_minor, 'receivedMinor' => $received, 'toConfirmMinor' => (int) $moved->whereNull('receipt_id')->sum('amount_minor'), 'leftMinor' => (int) $row->amount_minor - $received,
                'receipts' => self::receipts($moved),
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int,object>  $transfers
     * @return list<array{id:string,on:string,reference:?string,amountMinor:int}>
     */
    private static function receipts(Collection $transfers): array
    {
        $found = [];
        foreach ($transfers as $one) {
            if ($one->receipt_id !== null) {
                $found[] = ['id' => (string) $one->receipt_id, 'on' => AccountingInput::day($one->received_at), 'reference' => $one->transfer_reference, 'amountMinor' => (int) $one->amount_minor];
            }
        }

        return $found;
    }

    /** @return array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int} */
    private static function storedParts(string $calculation): array
    {
        $part = json_decode($calculation, true, 32, JSON_THROW_ON_ERROR)['this_certificate'];

        return ['workMinor' => (int) $part['work'], 'vatMinor' => (int) $part['vat'], 'retentionMinor' => (int) $part['retention'], 'advanceMinor' => (int) $part['recovery'],
            'deductionMinor' => (int) array_sum($part['deductions'])];
    }

    /**
     * Contracts whose payment rules were agreed after signing, with the figures they started from.
     *
     * @param  list<string>  $placeIds
     * @return array<string,PaymentRulesStart>
     */
    private function starts(array $placeIds): array
    {
        $starts = [];
        foreach ($placeIds === [] ? [] : DB::table('contract_payment_rules')->whereIn('contract_id', $placeIds)->orderBy('rules_version')->get() as $row) {
            $start = PaymentRulesStart::fromRow($row);
            if ($start !== null) {
                $starts[(string) $row->contract_id] = $start;
            }
        }

        return $starts;
    }

    /**
     * A certificate from before the rules is inside the starting figures already.
     *
     * @param  array<string,mixed>  $certificate
     * @param  array<string,PaymentRulesStart>  $starts
     */
    private static function countsWith(array $certificate, array $starts): bool
    {
        return ! isset($starts[$certificate['placeId']]) || $certificate['splitSource'] === 'certificate';
    }

    /**
     * @param  list<array<string,mixed>>  $certificates
     * @param  array<string,PaymentRulesStart>  $starts
     */
    private static function sinceStart(array $certificates, array $starts, string $part): int
    {
        return array_sum(array_map(static fn (array $one): int => self::countsWith($one, $starts) ? ($one['split'][$part] ?? 0) : 0, $certificates));
    }

    /** @param  list<array<string,mixed>>  $payments */
    private static function baseOf(array $payments, string $kind): int
    {
        return array_sum(array_map(static fn (array $one): int => $one['kind'] === $kind ? $one['baseMinor'] : 0, $payments));
    }

    /**
     * @param  list<string>  $placeIds
     * @return list<array<string,mixed>>
     */
    private function outside(string $companyId, array $placeIds): array
    {
        $rows = DB::table('accounting_outside_certificates as certificate')->join('accounting_outside_projects as place', 'place.id', '=', 'certificate.place_id')
            ->where('certificate.company_id', $companyId)->whereIn('certificate.place_id', $placeIds)->whereNull('certificate.cancelled_at')
            ->orderBy('certificate.approved_on')->orderBy('certificate.created_at')->get(['certificate.*', 'place.client_name']);
        $received = DB::table('accounting_outside_receipts')->where('company_id', $companyId)->groupBy('certificate_id')->selectRaw('certificate_id, SUM(amount_minor) as total')->pluck('total', 'certificate_id');

        return $rows->map(fn (object $row): array => [
            'id' => (string) $row->id, 'source' => 'outside', 'placeId' => (string) $row->place_id, 'number' => $row->certificate_number, 'client' => $row->client_name, 'approvedOn' => $row->approved_on,
            'dueDate' => $row->due_date, 'approvedMinor' => (int) $row->approved_minor, 'receivedMinor' => (int) ($received[$row->id] ?? 0), 'toConfirmMinor' => 0,
            'leftMinor' => (int) $row->approved_minor - (int) ($received[$row->id] ?? 0), 'unsettledMinor' => 0, 'split' => $this->fromColumns($row), 'splitSource' => 'accountant', 'splitVersion' => 1, 'cancelled' => false, 'receipts' => [],
        ])->values()->all();
    }

    private function outsideCertificate(AccountingViewer $viewer, string $id): ?object
    {
        return DB::table('accounting_outside_certificates')->where('id', $id)->where('company_id', $viewer->companyId)->first();
    }

    /**
     * @param  array<string,string>  $accounts
     * @param  array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int}  $parts
     * @param  int  $unsettled  what the certificate came to, less what the owner approved; it waits on its own account
     * @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}|null null for a certificate with no money in it
     */
    private function certificateEntry(array $accounts, string $placeId, string $date, string $key, ?string $number, ?string $client, int $approved, array $parts, int $unsettled = 0): ?array
    {
        return self::entry($placeId, $date, 'certificate', $key, $number, $client, [
            [$accounts['client'], $approved], [$accounts['client-unsettled'], $unsettled], [$accounts['retention'], $parts['retentionMinor']], [$accounts['advance'], $parts['advanceMinor']],
            [$accounts['client-deductions'], $parts['deductionMinor']], [$accounts['income'], -$parts['workMinor']], [$accounts['vat-out'], -$parts['vatMinor']],
        ]);
    }

    /**
     * The advance is owed to the client until the certificates take it back; retention given back leaves what the client
     * holds; a settlement only moves what a certificate already counted, so it is no new income.
     *
     * @param  array<string,string>  $accounts
     * @param  array<string,mixed>  $payment
     * @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}|null
     */
    private function contractPaymentEntry(array $accounts, string $key, array $payment): ?array
    {
        [$kind, $account] = match ($payment['kind']) {
            ContractPayments::ADVANCE => ['advance', 'advance'], ContractPayments::RETENTION => ['retention-return', 'retention'], ContractPayments::SETTLEMENT => ['settlement', 'client-unsettled'],
            default => throw new LogicException("Unknown contract payment {$payment['kind']}."),
        };

        return self::entry($payment['placeId'], $payment['approvedOn'], $kind, $key, null, $payment['client'], [
            [$accounts['client'], $payment['approvedMinor']], [$accounts['client-deductions'], $payment['deductionMinor']],
            [$accounts[$account], -$payment['baseMinor']], [$accounts['vat-out'], -$payment['vatMinor']],
        ]);
    }

    /**
     * An entry from amounts with a sign: above zero is debit, below zero is credit. A certificate worked out to date can
     * give a little back, for example retention that reached its limit.
     *
     * @param  list<array{0:string,1:int}>  $amounts
     * @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}|null
     */
    private static function entry(string $placeId, string $date, string $kind, string $key, ?string $reference, ?string $party, array $amounts): ?array
    {
        $lines = array_map(static fn (array $line): array => [$line[0], max(0, $line[1]), max(0, -$line[1])], $amounts);

        return array_filter(array_column($amounts, 1)) === [] ? null : AccountingEntries::draft($placeId, $date, $kind, $key, $reference, $party, $lines);
    }

    /**
     * @param  array<string,string>  $accounts
     * @return array{placeId:?string,date:string,kind:string,sourceKey:string,reference:?string,party:?string,lines:list<array{0:string,1:int,2:int}>}
     */
    private function receiptEntry(array $accounts, string $placeId, string $date, string $key, ?string $reference, ?string $client, int $amount): array
    {
        return AccountingEntries::draft($placeId, $date, 'certificate-receipt', $key, $reference, $client, [[$accounts['bank'], $amount, 0], [$accounts['client'], 0, $amount]]);
    }

    /**
     * @param  list<string>  $others
     * @return array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int}|null
     */
    private function parts(mixed $input, array $others): ?array
    {
        if (! AccountingInput::has($input, [...self::PARTS, ...$others])) {
            return null;
        }
        foreach (self::PARTS as $part) {
            if (! AccountingInput::minor($input[$part])) {
                return null;
            }
        }

        return ['workMinor' => $input['workMinor'], 'vatMinor' => $input['vatMinor'], 'retentionMinor' => $input['retentionMinor'], 'advanceMinor' => $input['advanceMinor'], 'deductionMinor' => $input['deductionMinor']];
    }

    /** @param  array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int}  $parts */
    private function total(array $parts): int
    {
        return $parts['workMinor'] + $parts['vatMinor'] - $parts['retentionMinor'] - $parts['advanceMinor'] - $parts['deductionMinor'];
    }

    /**
     * @param  array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int}  $parts
     * @return array<string,int>
     */
    private function columns(array $parts): array
    {
        return ['work_minor' => $parts['workMinor'], 'vat_minor' => $parts['vatMinor'], 'retention_minor' => $parts['retentionMinor'], 'advance_minor' => $parts['advanceMinor'], 'deduction_minor' => $parts['deductionMinor']];
    }

    /** @return array{workMinor:int,vatMinor:int,retentionMinor:int,advanceMinor:int,deductionMinor:int} */
    private function fromColumns(object $row): array
    {
        return ['workMinor' => (int) $row->work_minor, 'vatMinor' => (int) $row->vat_minor, 'retentionMinor' => (int) $row->retention_minor, 'advanceMinor' => (int) $row->advance_minor, 'deductionMinor' => (int) $row->deduction_minor];
    }
}
