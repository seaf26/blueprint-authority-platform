<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Purchasing\Mail\PurchaseOrderMail;
use App\Modules\Stock\StockQuantity;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use stdClass;

/**
 * Part 6 of Purchasing (spec 382): the chosen offer becomes the order. A version that was sent is never changed again:
 * a change is a new version, and one that costs more than was approved waits for a Director.
 *
 * @phpstan-type Member array{accountId:string,companyId:string,jobs:list<string>,contract:SiteContractSnapshot}
 */
final readonly class PurchaseOrders
{
    /** Orders that still hold their chosen offer. */
    public const LIVE = ['draft', 'sent', 'closed'];

    /** Versions the supplier does not have yet. */
    public const OPEN_VERSION = ['ready', 'waiting-director', 'sent-back'];

    public function __construct(
        private PriceRequestStore $prices,
        private PurchaseOrderBoard $board,
        private PriceRequestBoard $clock,
        private PurchasingHistory $history,
        private DeliveryProgress $progress,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        $member = $this->prices->member($user, $contractId);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => $this->board->present($member)];
    }

    /** Copies the chosen offer. Nothing is typed again. @return array{status:string,result?:array<string,mixed>} */
    public function create(User $user, string $contractId, string $orderId, string $priceRequestId): array
    {
        return DB::transaction(function () use ($user, $contractId, $orderId, $priceRequestId): array {
            $member = $this->prices->member($user, $contractId, true);
            $request = $member === null ? null : DB::table('purchasing_price_requests')->where('id', $priceRequestId)->where('contract_id', $member['contract']->id)
                ->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($member === null || $request === null) {
                return ['status' => 'inaccessible'];
            }
            $same = DB::table('purchasing_orders')->where('id', $orderId)->first(['price_request_id']);
            if ($same !== null) {
                // The same press arrived twice: answer with the order it made.
                return $same->price_request_id === $request->id
                    ? ['status' => 'ready', 'result' => $this->board->present($member) + ['orderId' => $orderId]] : ['status' => 'conflict'];
            }
            if ($request->status !== 'chosen') {
                return ['status' => 'denied'];
            }
            if (DB::table('purchasing_orders')->where('price_request_id', $request->id)->whereIn('status', self::LIVE)->exists()) {
                return ['status' => 'has-order'];
            }
            $offer = DB::table('purchasing_price_asks')->where('id', $request->chosen_ask_id)->first();
            // Order numbers run across the company's contracts, so a supplier never gets the same number twice.
            DB::table('companies')->where('id', $member['companyId'])->lockForUpdate()->value('id');
            $number = (int) DB::table('purchasing_orders')->where('company_id', $member['companyId'])->max('order_number') + 1;
            $now = now();
            DB::table('purchasing_orders')->insert([
                'id' => $orderId, 'project_id' => $request->project_id, 'contract_id' => $request->contract_id, 'company_id' => $member['companyId'],
                'price_request_id' => $request->id, 'offer_id' => $offer->id, 'supplier_id' => $offer->supplier_id, 'order_number' => $number, 'supplier_name' => $offer->supplier_name,
                'currency' => $request->currency, 'status' => 'draft', 'latest_version' => 1, 'sent_version' => null, 'approved_total_minor' => $request->chosen_total_minor,
                'created_by_customer_account_id' => $member['accountId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $prices = DB::table('purchasing_offer_prices')->where('ask_id', $offer->id)->pluck('unit_price_minor', 'line_id');
            $lines = DB::table('purchasing_price_request_lines')->where('price_request_id', $request->id)->orderBy('position')->get()->map(static fn (stdClass $line): array => [
                'line_id' => (string) $line->id, 'position' => (int) $line->position, 'material' => (string) $line->material, 'detail' => $line->detail,
                'unit' => (string) $line->unit, 'quantity' => (string) $line->quantity, 'unit_price_minor' => (int) $prices[$line->id],
            ])->all();
            $this->insertVersion($orderId, 1, $lines, [
                'state' => 'ready', 'reason' => null, 'deliver_to' => $request->deliver_to, 'deliver_by' => $offer->arrives_by, 'payment_days' => $offer->payment_days, 'note' => null,
                'delivery_minor' => (int) $offer->delivery_minor, 'total_minor' => (int) $request->chosen_total_minor,
            ], $member['accountId']);
            $this->history->record($member['companyId'], 'order', $orderId, 'made', ['totalMinor' => (int) $request->chosen_total_minor], $member['accountId']);

            return ['status' => 'created', 'result' => $this->board->present($member) + ['orderId' => $orderId]];
        });
    }

    /** Saves the version that is not sent yet, or starts the next one. @return array{status:string,result?:array<string,mixed>} */
    public function revise(User $user, string $contractId, string $orderId, mixed $input, int $version): array
    {
        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order) use ($input): array {
            if (! in_array($order->status, ['draft', 'sent'], true)) {
                return ['status' => 'denied'];
            }
            $latest = $this->version($order, (int) $order->latest_version);
            $lines = $this->lines((string) $latest->id);
            $values = OrderInput::read($input, array_keys($lines));
            $sums = $values === null ? null : OrderSums::total(array_values($values['lines']), $values['row']['delivery_minor']);
            if ($values === null || $sums === null) {
                return ['status' => 'invalid'];
            }
            foreach ($this->progress->arrived((string) $order->id) as $id => $arrived) {
                if ($arrived > StockQuantity::stored($values['lines'][$id]['quantity'])) {
                    return ['status' => 'below-arrived'];
                }
            }
            $sent = $order->sent_version === null ? null : $this->version($order, (int) $order->sent_version);
            if ($sent !== null && $this->same($member, $sent, $values)) {
                return ['status' => 'no-change'];
            }
            $above = $sums['totalMinor'] > (int) $order->approved_total_minor;
            if ($values['reason'] === null && ($sent !== null || $above)) {
                return ['status' => 'change-reason'];
            }
            $row = $values['row'] + ['state' => $above ? 'waiting-director' : 'ready', 'reason' => $values['reason'], 'total_minor' => $sums['totalMinor']];
            $new = array_map(static fn (string $id): array => [
                'quantity' => $values['lines'][$id]['quantity'], 'unit_price_minor' => $values['lines'][$id]['unitPriceMinor'],
            ] + $lines[$id], array_keys($lines));
            $number = (int) $order->latest_version;
            if ($latest->state === 'sent') {
                $this->insertVersion((string) $order->id, ++$number, $new, $row, $member['accountId']);
            } else {
                DB::table('purchasing_order_versions')->where('id', $latest->id)->update($row + [
                    'made_by_customer_account_id' => $member['accountId'], 'made_at' => now(),
                    'decision' => null, 'decided_by_customer_account_id' => null, 'decided_at' => null, 'decision_note' => null,
                ]);
                foreach ($new as $line) {
                    DB::table('purchasing_order_lines')->where('version_id', $latest->id)->where('line_id', $line['line_id'])
                        ->update(['quantity' => $line['quantity'], 'unit_price_minor' => $line['unit_price_minor']]);
                }
            }

            return ['update' => ['latest_version' => $number], 'action' => $above ? 'changed-for-approval' : 'changed',
                'details' => ['version' => $number, 'note' => $values['reason'], 'totalMinor' => $sums['totalMinor'], 'approvedMinor' => (int) $order->approved_total_minor]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function decide(User $user, string $contractId, string $orderId, string $decision, mixed $note, int $version): array
    {
        $note = PurchasingText::clean($note, 1000, $decision === 'send-back', true);

        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order) use ($decision, $note): array {
            $open = $this->open($order);
            if ($open?->state !== 'waiting-director' || ! in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true)) {
                return ['status' => 'denied'];
            }
            if ($open->made_by_customer_account_id === $member['accountId']) {
                return ['status' => 'own-change'];
            }
            if ($note === false) {
                return ['status' => 'invalid'];
            }
            $approved = $decision === 'approve';
            DB::table('purchasing_order_versions')->where('id', $open->id)->update([
                'state' => $approved ? 'ready' : 'sent-back', 'decision' => $approved ? 'approved' : 'sent-back',
                'decided_by_customer_account_id' => $member['accountId'], 'decided_at' => now(), 'decision_note' => $note,
            ]);

            return ['update' => $approved ? ['approved_total_minor' => (int) $open->total_minor] : [], 'action' => $approved ? 'approved' : 'sent-back',
                'details' => ['version' => (int) $open->version, 'note' => $note, 'totalMinor' => (int) $open->total_minor]];
        });
    }

    /** Drops a change that was never sent: the supplier's version stays. @return array{status:string,result?:array<string,mixed>} */
    public function drop(User $user, string $contractId, string $orderId, int $version): array
    {
        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order): array {
            $open = $this->open($order);
            if ($open === null || $order->sent_version === null) {
                return ['status' => 'denied'];
            }
            DB::table('purchasing_order_lines')->where('version_id', $open->id)->delete();
            DB::table('purchasing_order_versions')->where('id', $open->id)->delete();

            return ['update' => ['latest_version' => (int) $order->sent_version], 'action' => 'change-dropped',
                'details' => ['version' => (int) $open->version, 'note' => $open->reason, 'totalMinor' => (int) $open->total_minor]];
        });
    }

    /** From here on this version is locked. @return array{status:string,result?:array<string,mixed>} */
    public function send(User $user, string $contractId, string $orderId, string $how, int $version): array
    {
        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order) use ($how): array {
            $open = $this->open($order);
            if ($open?->state !== 'ready') {
                return ['status' => 'denied'];
            }
            $email = $how === 'email' ? $this->supplierEmail($order) : null;
            if ($how === 'email' && $email === null) {
                return ['status' => 'no-email'];
            }
            $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
            $now = now();
            if ($order->sent_version !== null) {
                DB::table('purchasing_order_versions')->where('order_id', $order->id)->where('version', $order->sent_version)->update(['state' => 'replaced']);
            }
            DB::table('purchasing_order_versions')->where('id', $open->id)->update([
                'state' => 'sent', 'sent_how' => $how, 'sent_by_customer_account_id' => $member['accountId'], 'sent_at' => $now,
                'vat_materials_percent' => $rules->vat_materials_percent ?? null, 'vat_delivery_percent' => $rules->vat_delivery_percent ?? null,
                'email' => $email, 'reply_to' => $this->board->answersTo($member['accountId']), 'last_emailed_at' => $email === null ? null : $now,
            ]);
            if ($email !== null) {
                $this->email($order, (string) $open->id, (int) $open->version === 1 ? 'order' : 'change', null);
            }

            return ['update' => ['status' => 'sent', 'sent_version' => (int) $open->version], 'action' => $how === 'email' ? 'sent-by-email' : 'given-on-paper',
                'details' => ['version' => (int) $open->version, 'totalMinor' => (int) $open->total_minor, 'email' => $email]];
        });
    }

    /** The version the supplier should have, by email once more. @return array{status:string,result?:array<string,mixed>} */
    public function emailAgain(User $user, string $contractId, string $orderId, int $version): array
    {
        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order): array {
            $sent = $order->status !== 'sent' ? null : $this->version($order, (int) $order->sent_version);
            if ($sent === null) {
                return ['status' => 'denied'];
            }
            $email = $this->supplierEmail($order);
            if ($email === null) {
                return ['status' => 'no-email'];
            }
            if (! $this->board->canEmailAgain($sent, $member['contract'])) {
                return ['status' => 'emailed-today'];
            }
            DB::table('purchasing_order_versions')->where('id', $sent->id)->update(['email' => $email, 'last_emailed_at' => now(), 'email_failed_at' => null]);
            $this->email($order, (string) $sent->id, (int) $sent->version === 1 ? 'order' : 'change', null);

            return ['update' => [], 'action' => 'emailed-again', 'details' => ['version' => (int) $sent->version, 'email' => $email]];
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function cancel(User $user, string $contractId, string $orderId, mixed $note, int $version): array
    {
        $note = PurchasingText::clean($note, 1000, true, true);

        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order) use ($note): array {
            if (! in_array($order->status, ['draft', 'sent'], true)) {
                return ['status' => 'denied'];
            }
            if ($note === false) {
                return ['status' => 'invalid'];
            }

            if (array_sum($this->progress->arrived((string) $order->id)) > 0) {
                return ['status' => 'has-deliveries'];
            }

            return $this->stop($order, 'cancelled', 'cancel', $note);
        });
    }

    /** The rest of a partly delivered order is not needed any more. @return array{status:string,result?:array<string,mixed>} */
    public function close(User $user, string $contractId, string $orderId, mixed $note, int $version): array
    {
        $note = PurchasingText::clean($note, 1000, true, true);

        return $this->change($user, $contractId, $orderId, $version, function (array $member, stdClass $order) use ($note): array {
            $arrived = $order->status === 'sent' ? $this->progress->arrived((string) $order->id) : [];
            $open = array_filter($arrived === [] ? [] : $this->lines((string) $this->version($order, (int) $order->sent_version)->id),
                static fn (array $line): bool => StockQuantity::stored($line['quantity']) > ($arrived[$line['line_id']] ?? 0));
            if (array_sum($arrived) === 0 || $open === []) {
                return ['status' => 'denied'];
            }

            return $note === false ? ['status' => 'invalid'] : $this->stop($order, 'closed', 'close', $note);
        });
    }

    /**
     * Ends an order and tells a supplier who had it by email.
     *
     * @return array<string,mixed>
     */
    private function stop(stdClass $order, string $status, string $letter, string $note): array
    {
        $sent = $order->sent_version === null ? null : $this->version($order, (int) $order->sent_version);
        if ($sent?->email !== null) {
            DB::table('purchasing_order_versions')->where('id', $sent->id)->update(['last_emailed_at' => now(), 'email_failed_at' => null]);
            $this->email($order, (string) $sent->id, $letter, $note);
        }

        return ['update' => ['status' => $status], 'action' => $status, 'details' => ['note' => $note, 'was' => (string) $order->status]];
    }

    /**
     * One version-checked change at a time, under the contract lock.
     *
     * @param  callable(Member,stdClass):array<string,mixed>  $work
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function change(User $user, string $contractId, string $orderId, int $version, callable $work): array
    {
        return DB::transaction(function () use ($user, $contractId, $orderId, $version, $work): array {
            $member = $this->prices->member($user, $contractId, true);
            $order = $member === null ? null : DB::table('purchasing_orders')->where('id', $orderId)->where('contract_id', $member['contract']->id)
                ->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($member === null || $order === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $order->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            $outcome = $work($member, $order);
            if (isset($outcome['status'])) {
                return $outcome;
            }
            DB::table('purchasing_orders')->where('id', $order->id)->update($outcome['update'] + ['record_version' => $version + 1, 'updated_at' => now()]);
            $this->history->record($member['companyId'], 'order', (string) $order->id, $outcome['action'], $outcome['details'], $member['accountId']);

            return ['status' => 'ready', 'result' => $this->board->present($member)];
        });
    }

    /**
     * @param  list<array<string,mixed>>  $lines
     * @param  array<string,mixed>  $row
     */
    private function insertVersion(string $orderId, int $number, array $lines, array $row, string $accountId): void
    {
        $id = (string) Str::uuid();
        DB::table('purchasing_order_versions')->insert($row + ['id' => $id, 'order_id' => $orderId, 'version' => $number, 'made_by_customer_account_id' => $accountId, 'made_at' => now()]);
        DB::table('purchasing_order_lines')->insert(array_map(static fn (array $line): array => ['version_id' => $id] + $line, $lines));
    }

    private function version(stdClass $order, int $number): stdClass
    {
        return DB::table('purchasing_order_versions')->where('order_id', $order->id)->where('version', $number)->firstOrFail();
    }

    /** The version that was not sent yet, if there is one. */
    private function open(stdClass $order): ?stdClass
    {
        $latest = in_array($order->status, ['draft', 'sent'], true) ? $this->version($order, (int) $order->latest_version) : null;

        return $latest !== null && in_array($latest->state, self::OPEN_VERSION, true) ? $latest : null;
    }

    /** @return array<string,array<string,mixed>> line id => row, in order */
    private function lines(string $versionId): array
    {
        return DB::table('purchasing_order_lines')->where('version_id', $versionId)->orderBy('position')
            ->get(['line_id', 'position', 'material', 'detail', 'unit', 'quantity', 'unit_price_minor'])->keyBy('line_id')->map(static fn (stdClass $line): array => (array) $line)->all();
    }

    /**
     * True when the supplier already has exactly this. The company's own VAT rates count: they are printed on the order.
     *
     * @param  Member  $member
     * @param  array{lines:array<string,array{quantity:string,unitPriceMinor:int}>,row:array<string,mixed>,reason:?string}  $values
     */
    private function same(array $member, stdClass $sent, array $values): bool
    {
        $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
        $before = [
            'deliver_to' => $sent->deliver_to, 'deliver_by' => substr((string) $sent->deliver_by, 0, 10), 'payment_days' => $sent->payment_days === null ? null : (int) $sent->payment_days,
            'note' => $sent->note, 'delivery_minor' => (int) $sent->delivery_minor,
        ];
        foreach ($this->lines((string) $sent->id) as $id => $line) {
            if ($line['quantity'] !== $values['lines'][$id]['quantity'] || (int) $line['unit_price_minor'] !== $values['lines'][$id]['unitPriceMinor']) {
                return false;
            }
        }

        return $before === $values['row'] && OrderSums::percent($sent->vat_materials_percent) === OrderSums::percent($rules->vat_materials_percent ?? null)
            && OrderSums::percent($sent->vat_delivery_percent) === OrderSums::percent($rules->vat_delivery_percent ?? null);
    }

    private function supplierEmail(stdClass $order): ?string
    {
        $email = DB::table('purchasing_suppliers')->where('id', $order->supplier_id)->value('email');

        return $email === null ? null : (string) $email;
    }

    /** After the save, and only to this supplier. */
    private function email(stdClass $order, string $versionId, string $letter, ?string $note): void
    {
        $sent = DB::table('purchasing_order_versions')->where('id', $versionId)->firstOrFail();
        $lines = array_values(array_filter($this->lines($versionId), static fn (array $line): bool => (float) $line['quantity'] > 0));
        $mail = new PurchaseOrderMail(
            versionId: $versionId, letter: $letter, companyId: (string) $order->company_id, supplierName: (string) $order->supplier_name,
            number: PurchaseOrderBoard::label((int) $order->order_number), version: (int) $sent->version, date: Carbon::parse((string) $sent->sent_at)->setTimezone($this->clock->zone((string) $order->project_id))->toDateString(),
            lines: array_map(static fn (array $line): array => [
                'material' => (string) $line['material'], 'detail' => $line['detail'], 'unit' => (string) $line['unit'], 'quantity' => (string) $line['quantity'],
                'unitPriceMinor' => (int) $line['unit_price_minor'], 'amountMinor' => (int) OfferTotals::amount((string) $line['quantity'], (int) $line['unit_price_minor']),
            ], $lines),
            currency: (string) $order->currency, deliveryMinor: (int) $sent->delivery_minor, totalMinor: (int) $sent->total_minor,
            vat: OrderSums::vat((int) $sent->total_minor - (int) $sent->delivery_minor, (int) $sent->delivery_minor, OrderSums::percent($sent->vat_materials_percent), OrderSums::percent($sent->vat_delivery_percent)),
            deliverBy: substr((string) $sent->deliver_by, 0, 10), deliverTo: (string) $sent->deliver_to, paymentDays: $sent->payment_days === null ? null : (int) $sent->payment_days,
            note: in_array($letter, ['order', 'change'], true) ? $sent->note : $note, answersTo: (string) $sent->reply_to,
        );
        $email = (string) $sent->email;
        DB::afterCommit(static function () use ($email, $mail): void {
            Mail::to($email)->queue($mail);
        });
    }
}
