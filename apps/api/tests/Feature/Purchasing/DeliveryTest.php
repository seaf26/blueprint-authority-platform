<?php

namespace Tests\Feature\Purchasing;

use App\Modules\Purchasing\Mail\PurchaseOrderMail;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;

/** Spec 383: what arrived on a purchase order, typed once and counted once, and never a price. */
final class DeliveryTest extends PurchaseOrderTestCase
{
    protected const PEOPLE = parent::PEOPLE + [
        'keeper' => ['e7000000-0000-4000-8000-00000000001a', self::CONTRACTOR_COMPANY, ['contractor-storekeeper']],
        'keeperBuyer' => ['e7000000-0000-4000-8000-00000000001b', self::CONTRACTOR_COMPANY, ['contractor-storekeeper', 'contractor-buyer']],
    ];

    private const STORE = 'e7000000-0000-4000-8000-0000000000a1';

    private const BARS = 'e7000000-0000-4000-8000-0000000000a2';

    private const DELIVERY = 'e7000000-0000-4000-8000-0000000000a3';

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        $this->make();
        $this->step('buyer', 'send', ['how' => 'paper'])->assertOk();
    }

    protected function grant(string $accountId, string $companyId, string $role): void
    {
        parent::grant($accountId, $companyId, $role);
        if ($role === 'contractor-storekeeper') {
            DB::table('scoped_access_grants')->where('customer_account_id', $accountId)->where('role_id', $role)->update(['permission_ids' => json_encode(['stock.store.keep'])]);
        }
    }

    private function openStore(string $unit = 'ton'): void
    {
        $keeper = self::PEOPLE['keeper'][0];
        $now = ['created_by_account_id' => $keeper, 'updated_by_account_id' => $keeper, 'created_at' => now(), 'updated_at' => now()];
        DB::table('stock_stores')->insert(['id' => self::STORE, 'company_id' => self::CONTRACTOR_COMPANY, 'kind' => 'site', 'place_key' => self::CONTRACT, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'name' => 'Site store', 'is_active' => true, 'record_version' => 1] + $now);
        DB::table('stock_materials')->insert(['id' => self::BARS, 'company_id' => self::CONTRACTOR_COMPANY, 'name_en' => 'Bars 16', 'unit' => $unit, 'is_active' => true, 'record_version' => 1] + $now);
    }

    private function path7(string $rest = ''): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/deliveries'.$rest;
    }

    /** @param array<string,mixed> $extra @return array<string,mixed> */
    private function came(string $counted, string $note = '', array $extra = [], string $line = self::ORDER_16): array
    {
        return $extra + ['lineId' => $line, 'noteQuantity' => $note === '' ? $counted : $note, 'countedQuantity' => $counted, 'refusedQuantity' => '0', 'refusedReason' => null,
            'needsInspection' => false, 'storeMaterialId' => null, 'sameUnit' => false];
    }

    /** @param list<array<string,mixed>> $lines */
    private function receive(string $by, array $lines, ?string $note = null, ?string $id = null, ?string $savedAt = null): TestResponse
    {
        return $this->as($by)->postJson($this->path7(), ['deliveryId' => $id ?? $this->id(), 'orderId' => self::ORDER, 'noteNumber' => $note, 'lines' => $lines, 'savedOnSiteAt' => $savedAt]);
    }

    private function lineStep(string $by, TestResponse $from, string $step, array $body = []): TestResponse
    {
        $delivery = $from->json('data.orders.0.deliveries.0');

        return $this->as($by)->postJson($this->path7("/{$delivery['id']}/lines/{$delivery['lines'][0]['id']}/commands:{$step}"), $body);
    }

    private function answer(string $formId, string $decision): void
    {
        DB::table('site_forms')->where('id', $formId)->update(['state' => 'answered', 'reply' => json_encode(['decision' => $decision]), 'replied_at' => now()]);
    }

    private function balance(): string
    {
        return (string) (DB::table('stock_balances')->where('store_id', self::STORE)->where('material_id', self::BARS)->value('quantity') ?? '0.000');
    }

    public function test_the_site_counts_missing_stays_open_and_the_buyer_is_told(): void
    {
        $day = $this->receive('siteEngineer', [$this->came('13', '14')], 'N-1')->assertCreated();
        $order = $day->json('data.orders.0');
        $this->assertSame(['14.000', '13.000', '13.000', '1.000'], [$order['lines'][0]['ordered'], $order['lines'][0]['arrived'], $order['lines'][0]['accepted'], $order['lines'][0]['open']]);
        $this->assertSame([false, 1, 'N-1', 'Synthetic siteEngineer', false], [$order['complete'], $order['deliveries'][0]['number'], $order['deliveries'][0]['noteNumber'], $order['deliveries'][0]['receivedBy'], $order['deliveries'][0]['hasPhoto']]);
        $this->as('buyer')->getJson($this->orders())->assertJsonPath('data.orders.0.arrived.0.open', '1.000')->assertJsonPath('data.orders.0.deliveries', 1)
            ->assertJsonPath('data.orders.0.canCancel', false)->assertJsonPath('data.orders.0.canClose', true);
        $bell = collect($this->as('buyer')->getJson('/api/v1/me/notifications')->json('data.items'))->where('kind', 'purchase-delivery')->values();
        $this->assertSame([['delivery-problem', 'PO-001']], $bell->map(static fn (array $item): array => [$item['code'], $item['drawingNumber']])->all());
        // The rest comes, and the order is complete.
        $this->receive('siteEngineer', [$this->came('1'), $this->came('6', '6', [], self::ORDER_10)], 'N-2')->assertCreated()->assertJsonPath('data.orders.0.complete', true)->assertJsonPath('data.orders.0.canReceive', false);
        $this->as('buyer')->getJson($this->orders())->assertJsonPath('data.orders.0.complete', true)->assertJsonPath('data.orders.0.canClose', false);
        $this->assertSame(0, DB::table('site_audits')->count());
    }

    public function test_no_price_reaches_this_page_whoever_opens_it(): void
    {
        $this->vat('10', '10');
        $this->openStore();
        $this->receive('keeper', [$this->came('2', '2', ['storeMaterialId' => self::BARS])])->assertCreated();
        foreach (['keeper', 'siteEngineer', 'siteManager', 'director', 'buyer'] as $person) {
            $answer = $this->as($person)->getJson($this->path7())->assertOk();
            $this->assertStringContainsString('no-store', (string) $answer->headers->get('Cache-Control'));
            $text = (string) $answer->getContent();
            foreach (['4050000', '56700000', '82000000', '1000000', 'inor"', 'ercent', 'vat', 'paymentDays', 'total', 'EGP', 'delta@'] as $money) {
                $this->assertStringNotContainsStringIgnoringCase($money, $text, "{$person}: {$money}");
            }
        }
        // The Storekeeper gets nothing else of Purchasing.
        foreach ([$this->orders(), $this->path(), '/api/v1/contracts/'.self::CONTRACT.'/price-requests', '/api/v1/company/purchasing'] as $path) {
            $this->as('keeper')->getJson($path)->assertNotFound();
        }
        foreach (['owner', 'residentEngineer', 'colleague', 'documentController'] as $person) {
            $this->as($person)->getJson($this->path7())->assertNotFound();
            $this->receive($person, [$this->came('1')])->assertNotFound();
        }
        $this->receive('siteManager', [$this->came('1')])->assertForbidden();
        $this->receive('director', [$this->came('1')])->assertForbidden();
    }

    public function test_nobody_receives_what_they_ordered(): void
    {
        $this->receive('buyer', [$this->came('1')])->assertForbidden();
        $this->revise('engineerDirector', '13', '6')->assertOk();
        $this->receive('engineerDirector', [$this->came('1')])->assertForbidden()->assertJsonPath('error.code', 'OWN_ORDER');
        $this->receive('keeperBuyer', [$this->came('1')])->assertCreated();
        $this->step('keeperBuyer', 'send', ['how' => 'paper'])->assertOk();
        $this->receive('keeperBuyer', [$this->came('1')])->assertForbidden()->assertJsonPath('error.code', 'OWN_ORDER');
        $this->as('keeperBuyer')->getJson($this->path7())->assertJsonPath('data.orders.0.canReceive', false)->assertJsonPath('data.orders.0.youOrdered', true);
    }

    public function test_extra_material_waits_until_the_order_is_changed(): void
    {
        $this->receive('siteEngineer', [$this->came('14.001')])->assertStatus(422)->assertJsonPath('error.code', 'MORE_THAN_ORDERED');
        // The extra goes back on the truck: that is possible at once.
        $this->receive('siteEngineer', [$this->came('15', '15', ['refusedQuantity' => '1', 'refusedReason' => 'Not ordered'])])->assertCreated()->assertJsonPath('data.orders.0.lines.0.accepted', '14.000');
        $this->receive('siteEngineer', [$this->came('1')])->assertStatus(422);
        $this->revise('buyer', '15', '6')->assertOk();
        // Not sent to the supplier yet, so it does not count yet.
        $this->receive('siteEngineer', [$this->came('1')])->assertStatus(422);
        $this->step('director', 'decide', ['decision' => 'approve', 'note' => null])->assertOk();
        $this->step('buyer', 'send', ['how' => 'paper'])->assertOk();
        $this->receive('siteEngineer', [$this->came('1')])->assertCreated();
    }

    public function test_the_order_cannot_go_below_what_arrived_or_be_cancelled_but_its_rest_can_be_stopped(): void
    {
        DB::table('purchasing_order_versions')->update(['email' => 'delta@supplier.test']);
        $this->step('buyer', 'close', ['note' => 'Enough'])->assertForbidden();
        $this->receive('siteEngineer', [$this->came('10')])->assertCreated();
        $this->revise('buyer', '9.999', '6')->assertStatus(422)->assertJsonPath('error.code', 'BELOW_ARRIVED');
        $this->revise('buyer', '10', '6')->assertOk();
        $this->step('buyer', 'cancel', ['note' => 'Stop'])->assertStatus(409)->assertJsonPath('error.code', 'HAS_DELIVERIES');
        $this->step('buyer', 'close', ['note' => ''])->assertStatus(422);
        $this->step('buyer', 'close', ['note' => 'The site has enough'])->assertOk()->assertJsonPath('data.orders.0.status', 'closed');
        Mail::assertQueued(PurchaseOrderMail::class, static fn (PurchaseOrderMail $mail): bool => $mail->letter === 'close');
        $this->receive('siteEngineer', [$this->came('1')])->assertStatus(409)->assertJsonPath('error.code', 'ORDER_STOPPED');
        $this->revise('buyer', '11', '6')->assertForbidden();
    }

    public function test_the_storekeeper_types_once_and_the_store_counts_once(): void
    {
        $this->openStore();
        $page = $this->as('keeper')->getJson($this->path7())->assertOk()->assertJsonPath('data.store.youKeepIt', true)->assertJsonPath('data.storeMaterials.0.id', self::BARS);
        $this->assertNull($page->json('data.orders.0.lines.0.storeMaterialId'));
        $id = $this->id();
        $lines = [$this->came('5', '6', ['storeMaterialId' => self::BARS, 'refusedQuantity' => '1', 'refusedReason' => 'Rusty'])];
        $saved = $this->receive('keeper', $lines, 'N-1', $id, '2026-12-23T08:00:00Z')->assertCreated();
        $this->receive('keeper', $lines, 'N-1', $id)->assertOk();
        $receipt = DB::table('stock_receipts')->sole();
        $this->assertSame(['in-store', '5.000', '1.000', '6.000', 'N-1', 'Delta Steel', 'Rusty'],
            [$receipt->state, $receipt->counted_quantity, $receipt->refused_quantity, $receipt->note_quantity, $receipt->note_number, $receipt->supplier, $receipt->refused_reason]);
        $this->assertSame('4.000', $this->balance());
        $this->assertSame(['4.000', '10.000', self::BARS], [$saved->json('data.orders.0.lines.0.arrived'), $saved->json('data.orders.0.lines.0.open'), $saved->json('data.orders.0.lines.0.storeMaterialId')]);
        $this->assertNotNull($saved->json('data.orders.0.deliveries.0.savedOnSiteAt'));
        // The same note cannot be entered a second time, by anybody.
        $this->receive('siteEngineer', [$this->came('1')], ' n-1 ')->assertStatus(409)->assertJsonPath('error.code', 'SAME_NOTE');
        // A Site Engineer never writes in the store, but records what goes straight to the work.
        $this->receive('siteEngineer', [$this->came('1', '1', ['storeMaterialId' => self::BARS])])->assertForbidden();
        $this->receive('siteEngineer', [$this->came('1')], 'N-9')->assertCreated();
        $this->assertSame('4.000', $this->balance());
    }

    public function test_a_refusal_by_the_store_leaves_nothing_behind(): void
    {
        $this->openStore('kg');
        $line = $this->came('5', '5', ['storeMaterialId' => self::BARS]);
        $this->receive('keeper', [$line])->assertStatus(422)->assertJsonPath('error.code', 'STORE_UNITS_DIFFER');
        $this->receive('keeper', [$line], 'N-1', null, '2026-12-23T08:00')->assertStatus(422);
        $this->receive('keeper', [['storeMaterialId' => $this->id()] + $line])->assertStatus(422);
        $this->assertSame([0, 0, 0], [DB::table('purchasing_deliveries')->count(), DB::table('stock_receipts')->count(), DB::table('stock_movements')->count()]);
        $this->receive('keeper', [['sameUnit' => true] + $line])->assertCreated();
        $this->assertSame('5.000', $this->balance());
    }

    public function test_undoing_puts_both_sides_back_from_either_page(): void
    {
        $this->openStore();
        $saved = $this->receive('keeper', [$this->came('5', '5', ['storeMaterialId' => self::BARS])], 'N-1');
        $this->lineStep('siteManager', $saved, 'take-back', ['reason' => 'Typed twice'])->assertForbidden();
        $this->lineStep('keeper', $saved, 'take-back', ['reason' => ' '])->assertStatus(422);
        $undone = $this->lineStep('keeper', $saved, 'take-back', ['reason' => 'Typed twice'])->assertOk();
        $this->assertSame(['taken-back', '0.000', '14.000'], [$undone->json('data.orders.0.deliveries.0.lines.0.state'), $undone->json('data.orders.0.lines.0.arrived'), $undone->json('data.orders.0.lines.0.open')]);
        $this->assertSame(['0.000', 'taken-back'], [$this->balance(), DB::table('stock_receipts')->value('state')]);
        // The note may be used again now, and undoing on the Stock page opens the order by itself.
        $this->receive('keeper', [$this->came('3', '3', ['storeMaterialId' => self::BARS])], 'N-1')->assertCreated();
        $receipt = DB::table('stock_receipts')->where('state', 'in-store')->value('id');
        $this->as('keeper')->postJson("/api/v1/company/stock/receipts/{$receipt}/commands:take-back", ['recordVersion' => 1, 'reason' => 'Wrong truck'])->assertOk();
        $this->as('keeper')->getJson($this->path7())->assertJsonPath('data.orders.0.lines.0.arrived', '0.000')->assertJsonPath('data.orders.0.deliveries.0.lines.0.takenBackReason', 'Wrong truck');
        // Straight to the work: the person who received it, or the Site Manager.
        $direct = $this->receive('siteEngineer', [$this->came('2')]);
        $this->lineStep('keeper', $direct, 'take-back', ['reason' => 'No'])->assertForbidden();
        $this->lineStep('siteManager', $direct, 'take-back', ['reason' => 'Other site'])->assertOk()->assertJsonPath('data.orders.0.lines.0.open', '14.000');
        $this->lineStep('siteManager', $direct, 'take-back', ['reason' => 'Again'])->assertStatus(409);
    }

    public function test_a_delivery_already_typed_in_the_store_joins_its_order_once(): void
    {
        $this->openStore();
        $this->as('keeper')->postJson('/api/v1/company/stock/stores/'.self::STORE.'/receipts', ['id' => $receipt = $this->id(), 'materialId' => self::BARS, 'noteNumber' => 'N-5', 'supplier' => null, 'noteQuantity' => 8,
            'countedQuantity' => 8, 'refusedQuantity' => 0, 'refusedReason' => null, 'needsInspection' => false, 'direct' => null, 'savedOnSiteAt' => null])->assertSuccessful();
        $this->as('siteEngineer')->getJson($this->path7())->assertJsonPath('data.storeDeliveries', []);
        $this->as('keeper')->getJson($this->path7())->assertJsonPath('data.storeDeliveries.0.id', $receipt)->assertJsonPath('data.storeDeliveries.0.quantity', '8.000');
        $attach = fn (string $by, string $line) => $this->as($by)->postJson($this->path7('/commands:attach'), ['deliveryId' => $this->id(), 'orderId' => self::ORDER, 'lineId' => $line, 'storeDeliveryId' => $receipt, 'sameUnit' => false]);
        $attach('siteEngineer', self::ORDER_16)->assertForbidden();
        $attach('keeper', self::ORDER_10)->assertStatus(422)->assertJsonPath('error.code', 'MORE_THAN_ORDERED');
        $attach('keeper', self::ORDER_16)->assertCreated()->assertJsonPath('data.orders.0.lines.0.open', '6.000')->assertJsonPath('data.orders.0.deliveries.0.noteNumber', 'N-5')->assertJsonPath('data.storeDeliveries', []);
        $attach('keeper', self::ORDER_16)->assertStatus(409);
        $this->assertSame('8.000', $this->balance());
    }

    public function test_the_consultant_answers_on_the_existing_form_and_refused_material_opens_again(): void
    {
        $waits = $this->receive('siteEngineer', [$this->came('10', '10', ['needsInspection' => true])], 'N-1')->assertCreated();
        $this->assertSame(['inspection-not-sent', '10.000', '0.000', '4.000'], [$waits->json('data.orders.0.deliveries.0.lines.0.state'), $waits->json('data.orders.0.lines.0.arrived'),
            $waits->json('data.orders.0.lines.0.accepted'), $waits->json('data.orders.0.lines.0.open')]);
        $this->lineStep('director', $waits, 'ask-inspection')->assertForbidden();
        $formId = $this->lineStep('siteEngineer', $waits, 'ask-inspection')->assertOk()->json('data.formId');
        $this->assertSame($formId, $this->lineStep('siteEngineer', $waits, 'ask-inspection')->assertOk()->json('data.formId'));
        $form = DB::table('site_forms')->where('id', $formId)->first();
        $this->assertSame('material-delivery-inspection', $form->form_type);
        $this->assertStringContainsString('16 mm: 10 ton', $form->content);
        foreach (['Delta', 'PO-', 'RFQ', '4050000'] as $private) {
            $this->assertStringNotContainsString($private, $form->content);
        }
        DB::table('site_forms')->where('id', $formId)->update(['state' => 'submitted']);
        $state = fn () => $this->as('siteEngineer')->getJson($this->path7())->json('data.orders.0');
        $this->assertSame('inspection-waiting', $state()['deliveries'][0]['lines'][0]['state']);
        $this->answer($formId, 'approved');
        $this->assertSame(['accepted', '10.000'], [$state()['deliveries'][0]['lines'][0]['state'], $state()['lines'][0]['accepted']]);
        $this->answer($formId, 'not-approved');
        $this->assertSame(['refused', '0.000', '14.000'], [$state()['deliveries'][0]['lines'][0]['state'], $state()['lines'][0]['accepted'], $state()['lines'][0]['open']]);
        $this->assertContains('delivery-refused', collect($this->as('buyer')->getJson('/api/v1/me/notifications')->json('data.items'))->where('kind', 'purchase-delivery')->pluck('code')->all());
    }

    public function test_an_inspection_for_the_store_uses_the_stores_own_step(): void
    {
        $this->openStore();
        $waits = $this->receive('keeper', [$this->came('10', '10', ['needsInspection' => true, 'storeMaterialId' => self::BARS])], 'N-1')->assertCreated();
        $this->lineStep('keeper', $waits, 'ask-inspection')->assertForbidden();
        $formId = $this->lineStep('siteEngineer', $waits, 'ask-inspection')->assertOk()->json('data.formId');
        $this->assertSame($formId, DB::table('stock_receipts')->value('inspection_form_id'));
        $this->answer($formId, 'approved');
        // Accepted counts on the order at once; the store's balance waits for the Storekeeper, as today.
        $this->as('keeper')->getJson($this->path7())->assertJsonPath('data.orders.0.lines.0.accepted', '10.000')->assertJsonPath('data.orders.0.deliveries.0.lines.0.toPutInStore', true);
        $this->assertSame('0.000', $this->balance());
    }

    public function test_one_photo_of_the_note_by_the_person_who_received_it(): void
    {
        $this->receive('siteEngineer', [$this->came('1')], 'N-1', self::DELIVERY)->assertCreated();
        $path = $this->path7('/'.self::DELIVERY.'/photo');
        $photo = UploadedFile::fake()->image('note.jpg', 40, 40);
        $this->as('siteManager')->post($path, ['file' => $photo], ['Accept' => 'application/json'])->assertForbidden();
        $this->as('siteEngineer')->post($path, ['file' => UploadedFile::fake()->create('note.exe', 5)], ['Accept' => 'application/json'])->assertStatus(422);
        $this->as('siteEngineer')->getJson($path)->assertNotFound();
        $this->as('siteEngineer')->post($path, ['file' => $photo], ['Accept' => 'application/json'])->assertOk()->assertJsonPath('data.orders.0.deliveries.0.hasPhoto', true);
        $this->as('siteEngineer')->post($path, ['file' => UploadedFile::fake()->image('other.jpg', 60, 60)], ['Accept' => 'application/json'])->assertStatus(409);
        $this->as('buyer')->get($path)->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->as('owner')->getJson($path)->assertNotFound();
    }

    public function test_wrong_values_are_refused(): void
    {
        foreach ([[], [$this->came('1'), $this->came('1')], [$this->came('0', '0')], [$this->came('1', '1', ['refusedQuantity' => '2', 'refusedReason' => 'x'])],
            [$this->came('1', '1', ['refusedQuantity' => '1'])], [$this->came('1', '1', ['refusedReason' => 'x'])], [$this->came('-1', '1')], [$this->came('1.0001', '1')], [['price' => 1] + $this->came('1')],
            [$this->came('1', '1', [], self::LINE_16)]] as $lines) {
            $this->receive('siteEngineer', $lines)->assertStatus(422);
        }
        $this->assertSame(0, DB::table('purchasing_deliveries')->count());
        // On the note but not on the truck: written down, and still open.
        $this->receive('siteEngineer', [$this->came('0', '14')], 'N-1')->assertCreated()->assertJsonPath('data.orders.0.lines.0.open', '14.000');
    }

    public function test_the_receivers_hear_that_an_order_was_sent(): void
    {
        $codes = fn (string $person): array => collect($this->as($person)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->where('kind', 'purchase-delivery')->pluck('code')->all();
        $this->assertSame(['delivery-expected'], $codes('siteEngineer'));
        $this->assertSame([], $codes('buyer'));
        $this->openStore();
        $this->assertSame(['delivery-expected'], $codes('keeper'));
        $this->assertSame([], $codes('siteEngineer'));
        foreach (['owner', 'residentEngineer', 'siteManager'] as $person) {
            $this->assertSame([], $codes($person));
        }
        $this->receive('siteEngineer', [$this->came('1', '1', ['needsInspection' => true])])->assertCreated();
        $this->assertSame(['delivery-inspection'], $codes('siteEngineer'));
        $this->assertSame(['delivery-arrived'], $codes('buyer'));
        $this->assertSame([], $codes('keeper'));
    }
}
