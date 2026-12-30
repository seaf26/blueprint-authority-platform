<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Purchasing\Mail\PriceRequestMail;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use stdClass;

/**
 * Part 4 of Purchasing (spec 364): a Buyer or Director asks several suppliers for prices on one approved material
 * request, each by its own email, and types their answers in. Suppliers have no sign-in (owner decision 23 Dec 2026).
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class PriceRequests
{
    public function __construct(private PriceRequestStore $store, private PriceRequestBoard $board, private PurchasingHistory $history) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        $member = $this->store->member($user, $contractId);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => $this->board->present($member)];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function send(User $user, string $contractId, string $priceRequestId, array $input): array
    {
        $values = PriceRequestInput::request($input);

        return DB::transaction(function () use ($user, $contractId, $priceRequestId, $values): array {
            $member = $this->store->member($user, $contractId, true);
            if ($member === null) {
                return ['status' => 'inaccessible'];
            }
            if ($values === null || $values['answerBy'] < $this->board->today($member['contract'])) {
                return ['status' => 'invalid'];
            }
            // A second press of the same button never writes to the suppliers twice.
            $existing = DB::table('purchasing_price_requests')->where('id', $priceRequestId)->first(['contract_id', 'asked_by_customer_account_id']);
            if ($existing !== null) {
                return $existing->contract_id === $member['contract']->id && $existing->asked_by_customer_account_id === $member['accountId']
                    ? ['status' => 'ready', 'result' => ['priceRequestId' => $priceRequestId] + $this->board->present($member)] : ['status' => 'conflict'];
            }
            $request = DB::table('purchasing_material_requests')->where('id', $values['materialRequestId'])->where('contract_id', $member['contract']->id)
                ->where('company_id', $member['companyId'])->where('status', 'approved')->first(['id', 'needed_by']);
            $lines = $request === null ? collect() : DB::table('purchasing_material_request_lines')->where('request_id', $request->id)
                ->whereIn('id', $values['lineIds'])->orderBy('position')->get();
            $suppliers = $this->suppliers($member, $values['supplierIds']);
            if ($request === null || $lines->count() !== count($values['lineIds']) || $suppliers === null) {
                return ['status' => 'invalid'];
            }
            if (DB::table('purchasing_price_request_lines as line')->join('purchasing_price_requests as request', 'request.id', '=', 'line.price_request_id')
                ->whereIn('line.material_request_line_id', $values['lineIds'])->whereIn('request.status', PriceRequestStore::LIVE)->exists()) {
                return ['status' => 'already-asked'];
            }
            // The number runs across the company's contracts, so the company row, not the contract, keeps it free of races.
            DB::table('companies')->where('id', $member['companyId'])->lockForUpdate()->value('id');
            $now = now();
            DB::table('purchasing_price_requests')->insert([
                'id' => $priceRequestId, 'project_id' => $member['contract']->projectId, 'contract_id' => $member['contract']->id, 'company_id' => $member['companyId'],
                'material_request_id' => $request->id, 'status' => 'asking',
                'request_number' => (int) DB::table('purchasing_price_requests')->where('company_id', $member['companyId'])->max('request_number') + 1,
                'needed_by' => substr((string) $request->needed_by, 0, 10), 'answer_by' => $values['answerBy'], 'deliver_to' => $values['deliverTo'], 'message' => $values['message'],
                'reply_to' => (string) $user->email, 'currency' => (string) (DB::table('purchasing_rules')->where('company_id', $member['companyId'])->value('currency') ?? 'EGP'),
                'asked_by_customer_account_id' => $member['accountId'], 'asked_at' => $now, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            foreach ($lines->values() as $position => $line) {
                DB::table('purchasing_price_request_lines')->insert([
                    'id' => (string) Str::uuid(), 'price_request_id' => $priceRequestId, 'material_request_line_id' => $line->id, 'position' => $position + 1,
                    'material' => $line->material, 'detail' => $line->detail, 'unit' => $line->unit, 'quantity' => $line->quantity,
                ]);
            }
            $row = DB::table('purchasing_price_requests')->where('id', $priceRequestId)->first();
            $this->askSuppliers($row, $suppliers);
            $this->history->record($member['companyId'], 'price-request', $priceRequestId, 'asked', ['suppliers' => array_column($suppliers, 'name')], $member['accountId']);

            return ['status' => 'created', 'result' => ['priceRequestId' => $priceRequestId] + $this->board->present($member)];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function addSuppliers(User $user, string $contractId, string $priceRequestId, mixed $supplierIds, int $version): array
    {
        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($supplierIds): array {
            if ($row->status !== 'asking') {
                return ['status' => 'denied'];
            }
            $ids = PriceRequestInput::ids($supplierIds, PriceRequestInput::MAX_SUPPLIERS);
            $asked = DB::table('purchasing_price_asks')->where('price_request_id', $row->id)->pluck('supplier_id')->all();
            $suppliers = $ids === null || array_intersect($ids, $asked) !== [] || count($ids) + count($asked) > PriceRequestInput::MAX_SUPPLIERS
                ? null : $this->suppliers($member, $ids);
            // The email names a last day to answer, so it must still be ahead.
            if ($suppliers === null || substr((string) $row->answer_by, 0, 10) < $this->board->today($member['contract'])) {
                return ['status' => 'invalid'];
            }
            $this->askSuppliers($row, $suppliers);

            return ['update' => [], 'action' => 'suppliers-added', 'details' => ['suppliers' => array_column($suppliers, 'name')]];
        });
    }

    /** Writes again to the suppliers who have not answered. @return array{status:string,result?:array<string,mixed>} */
    public function remind(User $user, string $contractId, string $priceRequestId, mixed $answerBy, int $version): array
    {
        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($answerBy): array {
            if ($row->status !== 'asking') {
                return ['status' => 'denied'];
            }
            $today = $this->board->today($member['contract']);
            if (! MaterialRequestInput::isDate($answerBy) || $answerBy < $today) {
                return ['status' => 'invalid'];
            }
            $asks = DB::table('purchasing_price_asks')->where('price_request_id', $row->id)->where('state', 'asked')->whereNotNull('email')->get()
                ->filter(fn (stdClass $ask): bool => $this->board->canRemind($ask, $member['contract']))->values();
            if ($asks->isEmpty()) {
                return ['status' => 'nobody-to-remind'];
            }
            $row->answer_by = $answerBy;
            foreach ($asks as $ask) {
                DB::table('purchasing_price_asks')->where('id', $ask->id)
                    ->update(['last_emailed_at' => now(), 'email_failed_at' => null, 'reminders' => (int) $ask->reminders + 1]);
                $this->email($row, $ask, true);
            }

            return ['update' => ['answer_by' => $answerBy], 'action' => 'reminded', 'details' => ['suppliers' => $asks->pluck('supplier_name')->all(), 'answerBy' => $answerBy]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function saveOffer(User $user, string $contractId, string $priceRequestId, string $askId, mixed $input, int $version): array
    {
        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($askId, $input): array {
            $ask = $this->store->ask($row, $askId);
            if ($ask === null) {
                return ['status' => 'inaccessible'];
            }
            if ($row->status !== 'asking') {
                return ['status' => 'denied'];
            }
            $quantities = $this->store->quantities((string) $row->id);
            $offer = PriceRequestInput::offer($input, array_keys($quantities));
            // A complete offer whose total cannot be worked out has a price with too many zeros.
            if ($offer === null || (count($offer['prices']) === count($quantities)
                && OfferTotals::total($quantities, $offer['prices'], $offer['row']['delivery_minor']) === null)) {
                return ['status' => 'invalid'];
            }
            DB::table('purchasing_offer_prices')->where('ask_id', $askId)->delete();
            foreach ($offer['prices'] as $lineId => $price) {
                DB::table('purchasing_offer_prices')->insert(['ask_id' => $askId, 'line_id' => $lineId, 'unit_price_minor' => $price]);
            }
            DB::table('purchasing_price_asks')->where('id', $askId)->update($offer['row'] + ['answered_at' => now(), 'answered_by_customer_account_id' => $member['accountId']]);

            return ['update' => [], 'action' => match (true) {
                $offer['row']['state'] === 'declined' => 'declined',
                $ask->state === 'priced' => 'price-changed',
                default => 'price-typed',
            }, 'details' => ['suppliers' => [(string) $ask->supplier_name], 'prices' => $offer['prices'], 'deliveryMinor' => $offer['row']['delivery_minor']]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function cancel(User $user, string $contractId, string $priceRequestId, mixed $note, int $version): array
    {
        return $this->store->change($user, $contractId, $priceRequestId, $version, function (array $member, stdClass $row) use ($note): array {
            if (! in_array($row->status, PriceRequestStore::LIVE, true)) {
                return ['status' => 'denied'];
            }
            if (DB::table('purchasing_orders')->where('price_request_id', $row->id)->whereIn('status', PurchaseOrders::LIVE)->exists()) {
                return ['status' => 'has-order'];
            }
            $note = PurchasingText::clean($note, 1000, true, true);

            return $note === false ? ['status' => 'invalid']
                : ['update' => ['status' => 'cancelled'], 'action' => 'cancelled', 'details' => ['note' => $note, 'was' => (string) $row->status]];
        });
    }

    /**
     * The company's suppliers in use, or null when one of them is not.
     *
     * @param  Member  $member
     * @param  list<string>  $ids
     * @return list<array{id:string,name:string,email:?string}>|null
     */
    private function suppliers(array $member, array $ids): ?array
    {
        $rows = DB::table('purchasing_suppliers')->where('company_id', $member['companyId'])->where('is_active', true)->whereIn('id', $ids)
            ->orderBy('name')->get(['id', 'name', 'email']);

        return $rows->count() !== count($ids) ? null : $rows->map(static fn (stdClass $row): array => [
            'id' => (string) $row->id, 'name' => (string) $row->name, 'email' => $row->email === null ? null : (string) $row->email,
        ])->all();
    }

    /** @param  list<array{id:string,name:string,email:?string}>  $suppliers */
    private function askSuppliers(stdClass $row, array $suppliers): void
    {
        $now = now();
        foreach ($suppliers as $supplier) {
            $ask = [
                'id' => (string) Str::uuid(), 'price_request_id' => $row->id, 'supplier_id' => $supplier['id'], 'supplier_name' => $supplier['name'], 'email' => $supplier['email'],
                'state' => 'asked', 'asked_at' => $now, 'last_emailed_at' => $supplier['email'] === null ? null : $now,
            ];
            DB::table('purchasing_price_asks')->insert($ask);
            if ($supplier['email'] !== null) {
                $this->email($row, (object) $ask, false);
            }
        }
    }

    /** One email per supplier, after the save: nobody sees who else was asked. */
    private function email(stdClass $row, stdClass $ask, bool $reminder): void
    {
        $mail = new PriceRequestMail(
            askId: (string) $ask->id, companyId: (string) $row->company_id, supplierName: (string) $ask->supplier_name, number: PriceRequestBoard::label((int) $row->request_number),
            lines: DB::table('purchasing_price_request_lines')->where('price_request_id', $row->id)->orderBy('position')->get(['material', 'detail', 'unit', 'quantity'])
                ->map(static fn (stdClass $line): array => ['material' => (string) $line->material, 'detail' => $line->detail, 'unit' => (string) $line->unit, 'quantity' => (string) $line->quantity])->all(),
            neededBy: Carbon::parse((string) $row->needed_by)->toDateString(), answerBy: Carbon::parse((string) $row->answer_by)->toDateString(),
            deliverTo: (string) $row->deliver_to, note: $row->message, answersTo: (string) $row->reply_to, reminder: $reminder,
        );
        $email = (string) $ask->email;
        DB::afterCommit(static function () use ($email, $mail): void {
            Mail::to($email)->queue($mail);
        });
    }
}
