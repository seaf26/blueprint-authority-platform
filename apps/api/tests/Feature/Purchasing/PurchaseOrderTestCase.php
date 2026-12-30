<?php

namespace Tests\Feature\Purchasing;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** One offer of EGP 820,000.00 already chosen for 14 t and 6 t of steel, so a purchase order can be made (specs 382 and 383). */
abstract class PurchaseOrderTestCase extends PurchasingTestCase
{
    protected const SUPPLIER = 'e7000000-0000-4000-8000-000000000061';

    protected const REQUEST = 'e7000000-0000-4000-8000-000000000071';

    protected const LINE_16 = 'e7000000-0000-4000-8000-000000000081';

    protected const LINE_10 = 'e7000000-0000-4000-8000-000000000082';

    protected const PRICE_REQUEST = 'e7000000-0000-4000-8000-000000000091';

    protected const OFFER = 'e7000000-0000-4000-8000-000000000092';

    protected const ORDER_16 = 'e7000000-0000-4000-8000-000000000093';

    protected const ORDER_10 = 'e7000000-0000-4000-8000-000000000094';

    protected const ORDER = 'e7000000-0000-4000-8000-000000000095';

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $now = ['created_at' => now(), 'updated_at' => now()];
        $on = ['project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONTRACTOR_COMPANY];
        DB::table('purchasing_suppliers')->insert([
            'id' => self::SUPPLIER, 'company_id' => self::CONTRACTOR_COMPANY, 'name' => 'Delta Steel', 'email' => 'delta@supplier.test', 'is_active' => true, 'record_version' => 1,
        ] + $now);
        DB::table('purchasing_material_requests')->insert($on + [
            'id' => self::REQUEST, 'request_number' => 4, 'round' => 1, 'contract_work_item_id' => self::STEEL, 'item_code' => 'C-06', 'status' => 'approved', 'needed_by' => '2027-01-10',
            'place' => 'Block A, 2nd floor', 'over_need' => false, 'payload_sha256' => str_repeat('a', 64), 'submission_sequence' => 1,
            'requested_by_customer_account_id' => self::PEOPLE['siteEngineer'][0], 'submitted_at' => now(), 'decided_by_customer_account_id' => self::PEOPLE['siteManager'][0], 'decided_at' => now(), 'record_version' => 2,
        ] + $now);
        DB::table('purchasing_price_requests')->insert($on + [
            'id' => self::PRICE_REQUEST, 'material_request_id' => self::REQUEST, 'request_number' => 7, 'status' => 'chosen', 'needed_by' => '2027-01-10', 'answer_by' => '2026-12-28',
            'deliver_to' => 'Site gate 2, New Cairo', 'currency' => 'EGP', 'reply_to' => 'buyer@sahm.test', 'asked_by_customer_account_id' => self::PEOPLE['buyer'][0], 'asked_at' => now(),
            'chosen_ask_id' => self::OFFER, 'chosen_total_minor' => 82_000_000, 'lowest_total_minor' => 82_000_000, 'chosen_by_customer_account_id' => self::PEOPLE['buyer'][0], 'chosen_at' => now(),
            'decision' => 'approved', 'decided_by_customer_account_id' => self::PEOPLE['director'][0], 'decided_at' => now(), 'record_version' => 5,
        ] + $now);
        DB::table('purchasing_price_asks')->insert([
            'id' => self::OFFER, 'price_request_id' => self::PRICE_REQUEST, 'supplier_id' => self::SUPPLIER, 'supplier_name' => 'Delta Steel', 'email' => 'delta@supplier.test', 'state' => 'priced',
            'delivery_minor' => 1_000_000, 'arrives_by' => '2027-01-08', 'payment_days' => 30, 'asked_at' => now(), 'reminders' => 0,
        ]);
        foreach ([[self::ORDER_16, self::LINE_16, 1, '16 mm', '14.000'], [self::ORDER_10, self::LINE_10, 2, '10 mm', '6.000']] as [$id, $line, $position, $detail, $quantity]) {
            $material = ['position' => $position, 'material' => 'Steel bars', 'detail' => $detail, 'unit' => 'ton', 'quantity' => $quantity];
            DB::table('purchasing_material_request_lines')->insert(['id' => $line, 'request_id' => self::REQUEST, 'need' => null, 'asked_before' => '0.000'] + $material);
            DB::table('purchasing_price_request_lines')->insert(['id' => $id, 'price_request_id' => self::PRICE_REQUEST, 'material_request_line_id' => $line] + $material);
            DB::table('purchasing_offer_prices')->insert(['ask_id' => self::OFFER, 'line_id' => $id, 'unit_price_minor' => 4_050_000]);
        }
    }

    protected function orders(string $rest = ''): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/purchase-orders'.$rest;
    }

    protected function make(string $by = 'buyer', string $id = self::ORDER): TestResponse
    {
        return $this->as($by)->postJson($this->orders(), ['orderId' => $id, 'priceRequestId' => self::PRICE_REQUEST]);
    }

    /** @return array<string,mixed> */
    protected function order(TestResponse $response): array
    {
        return $response->json('data.orders.0');
    }

    /** @param array<string,mixed> $body */
    protected function step(string $by, string $step, array $body = [], string $id = self::ORDER): TestResponse
    {
        return $this->as($by)->postJson($this->orders("/{$id}/commands:{$step}"), $body + ['recordVersion' => $this->version($id)]);
    }

    /** @param array<string,mixed> $extra */
    protected function revise(string $by, string $of16, string $of10, array $extra = [], int $price = 4_050_000): TestResponse
    {
        return $this->as($by)->putJson($this->orders('/'.self::ORDER), ['recordVersion' => $this->version(self::ORDER), 'order' => $extra + [
            'lines' => [['lineId' => self::ORDER_16, 'quantity' => $of16, 'unitPriceMinor' => $price], ['lineId' => self::ORDER_10, 'quantity' => $of10, 'unitPriceMinor' => $price]],
            'deliveryMinor' => 1_000_000, 'deliverBy' => '2027-01-08', 'paymentDays' => 30, 'deliverTo' => 'Site gate 2, New Cairo', 'note' => null, 'reason' => 'The site needs a different quantity',
        ]]);
    }

    protected function vat(?string $materials, ?string $delivery): void
    {
        DB::table('purchasing_rules')->updateOrInsert(['company_id' => self::CONTRACTOR_COMPANY], [
            'buyer_limit_minor' => null, 'currency' => 'EGP', 'suppliers_to_ask' => 3, 'vat_materials_percent' => $materials, 'vat_delivery_percent' => $delivery,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    protected function id(): string
    {
        return (string) Str::uuid();
    }

    private function version(string $id): int
    {
        return (int) DB::table('purchasing_orders')->where('id', $id)->value('record_version');
    }
}
