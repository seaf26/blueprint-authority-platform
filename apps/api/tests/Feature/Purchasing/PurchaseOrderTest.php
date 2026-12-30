<?php

namespace Tests\Feature\Purchasing;

use App\Modules\Purchasing\Mail\PurchaseOrderMail;
use App\Modules\Purchasing\Services\OrderSums;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use RuntimeException;

/** Spec 382: the chosen offer becomes the order, a sent version is locked, and a dearer change needs a Director. */
final class PurchaseOrderTest extends PurchaseOrderTestCase
{
    public function test_the_chosen_offer_becomes_the_order_and_nothing_is_typed_again(): void
    {
        $this->as('buyer')->getJson($this->orders())->assertOk()->assertJsonPath('data.toOrder.0.supplierName', 'Delta Steel')
            ->assertJsonPath('data.toOrder.0.totalMinor', 82_000_000)->assertJsonPath('data.orders', []);
        $made = $this->make()->assertCreated()->assertJsonPath('data.toOrder', [])->assertJsonPath('data.orderId', self::ORDER);
        $order = $this->order($made);
        $this->assertSame([1, 'draft', 'Delta Steel', 82_000_000], [$order['number'], $order['status'], $order['supplierName'], $order['approvedTotalMinor']]);
        $this->assertSame(['ready', 82_000_000, 1_000_000, '2027-01-08', 30, 'Site gate 2, New Cairo'],
            [$order['open']['state'], $order['open']['totalMinor'], $order['open']['deliveryMinor'], $order['open']['deliverBy'], $order['open']['paymentDays'], $order['open']['deliverTo']]);
        $this->assertSame([['14.000', 4_050_000, 56_700_000], ['6.000', 4_050_000, 24_300_000]],
            array_map(static fn (array $line): array => [$line['quantity'], $line['unitPriceMinor'], $line['amountMinor']], $order['open']['lines']));
        $this->assertSame(['Synthetic buyer', 'Synthetic director'], [$order['choice']['by'], $order['choice']['approvedBy']]);
        $this->assertStringContainsString('no-store', (string) $made->headers->get('Cache-Control'));
        // The same press arriving twice makes one order; a second order for the same offer is refused.
        $this->make()->assertOk()->assertJsonCount(1, 'data.orders');
        $this->make('director', $this->id())->assertStatus(409)->assertJsonPath('error.code', 'HAS_ORDER');
        $this->assertSame(1, DB::table('purchasing_orders')->count());
        Mail::assertNothingOutgoing();
    }

    public function test_only_the_contractors_own_directors_and_buyers_open_orders(): void
    {
        $this->make()->assertCreated();
        foreach (['siteManager', 'siteEngineer', 'documentController', 'colleague', 'owner', 'residentEngineer'] as $person) {
            $this->as($person)->getJson($this->orders())->assertNotFound();
            $this->make($person, $this->id())->assertNotFound();
            $this->step($person, 'send', ['how' => 'email'])->assertNotFound();
            $this->revise($person, '1', '1')->assertNotFound();
        }
        $this->assertSame(0, DB::table('site_audits')->count());
    }

    public function test_without_the_companys_own_rate_there_is_no_vat_amount_anywhere(): void
    {
        $order = $this->order($this->make());
        $this->assertSame(['materialsPercent' => null, 'deliveryPercent' => null, 'amountMinor' => null, 'totalMinor' => null], $order['open']['vat']);
        $this->step('buyer', 'send', ['how' => 'email'])->assertOk();
        Mail::assertQueued(PurchaseOrderMail::class, function (PurchaseOrderMail $mail): bool {
            $html = $mail->render();
            $this->assertStringContainsString('rate not set yet', $html);
            $this->assertStringContainsString('النسبة لم تُحدد بعد', $html);
            $this->assertStringContainsString('820,000.00 EGP', $html);
            $this->assertStringNotContainsString('%<', $html);

            return true;
        });
    }

    public function test_the_companys_own_rates_are_used_and_frozen_when_the_order_is_sent(): void
    {
        $this->vat('10.50', null);
        // The delivery has a cost but no rate yet, so there is still no VAT amount.
        $this->assertNull($this->order($this->make())['open']['vat']['amountMinor']);
        $this->vat('10.50', '0');
        $sent = $this->order($this->step('buyer', 'send', ['how' => 'paper'])->assertOk());
        $this->assertSame(['materialsPercent' => '10.5', 'deliveryPercent' => '0', 'amountMinor' => 8_505_000, 'totalMinor' => 90_505_000], $sent['sent']['vat']);
        $this->vat('20', '20');
        $this->assertSame(8_505_000, $this->order($this->as('buyer')->getJson($this->orders()))['sent']['vat']['amountMinor']);
        // The rate that is printed on the order changed, so the same order may go out again as a new version.
        $this->revise('buyer', '14', '6')->assertOk()->assertJsonPath('data.orders.0.open.vat.amountMinor', 16_400_000);
        $this->assertSame(1, OrderSums::vat(50, 0, '1', null)['amountMinor']);
    }

    public function test_a_director_types_the_vat_rates_and_the_app_starts_with_none(): void
    {
        $this->as('buyer')->getJson('/api/v1/company/purchasing')->assertOk()->assertJsonPath('data.rules.vatMaterialsPercent', null)->assertJsonPath('data.rules.vatDeliveryPercent', null);
        $save = fn (string $by, mixed $materials, int $version = 0) => $this->as($by)->putJson('/api/v1/company/purchasing/rules', ['recordVersion' => $version,
            'rules' => ['buyerLimitMinor' => null, 'suppliersToAsk' => 3, 'vatMaterialsPercent' => $materials, 'vatDeliveryPercent' => null]]);
        $save('buyer', '5')->assertForbidden();
        foreach (['100.01', '-1', '5.123', 'five', 5, 5.5, '1e1'] as $wrong) {
            $save('director', $wrong)->assertStatus(422);
        }
        $save('director', '5.25')->assertOk()->assertJsonPath('data.rules.vatMaterialsPercent', '5.25')->assertJsonPath('data.rules.vatDeliveryPercent', null);
        $save('director', '0', 1)->assertOk()->assertJsonPath('data.rules.vatMaterialsPercent', '0');
        $save('director', null, 2)->assertOk()->assertJsonPath('data.rules.vatMaterialsPercent', null);
    }

    public function test_sending_locks_the_version_and_the_supplier_reads_only_what_concerns_them(): void
    {
        $this->make();
        $sent = $this->order($this->step('buyer', 'send', ['how' => 'email'])->assertOk());
        $this->assertSame(['sent', 'email', 'delta@supplier.test', false], [$sent['status'], $sent['sent']['sentHow'], $sent['sent']['email'], $sent['sent']['emailFailed']]);
        $this->assertNull($sent['open']);
        Mail::assertQueued(PurchaseOrderMail::class, 1);
        Mail::assertQueued(PurchaseOrderMail::class, function (PurchaseOrderMail $mail): bool {
            $html = $mail->render();
            $mail->assertTo('delta@supplier.test');
            $mail->assertHasReplyTo($this->users['buyer']->email);
            $this->assertStringContainsString('PO-001', $mail->envelope()->subject);
            foreach (['Purchase order', 'أمر شراء', '16 mm', '40,500.00 EGP', 'Site gate 2, New Cairo', 'Delta Steel'] as $text) {
                $this->assertStringContainsString($text, $html);
            }
            foreach (['Synthetic Purchasing', 'C-06', 'RFQ', 'MR-004', 'Synthetic buyer', 'Synthetic director'] as $private) {
                $this->assertStringNotContainsString($private, $html.$mail->envelope()->subject);
            }

            return true;
        });
        $this->step('buyer', 'send', ['how' => 'email'])->assertForbidden();
        // Nothing about the sent version changed when the next one is written.
        $before = DB::table('purchasing_order_versions')->where('version', 1)->first();
        $this->revise('buyer', '13', '6')->assertOk();
        $this->assertEquals($before, DB::table('purchasing_order_versions')->where('version', 1)->first());
        $this->assertSame('14.000', DB::table('purchasing_order_lines')->where('version_id', $before->id)->where('line_id', self::ORDER_16)->value('quantity'));
    }

    public function test_a_change_is_a_new_version_and_the_old_one_counts_until_the_new_one_is_sent(): void
    {
        $this->make();
        $this->step('buyer', 'send', ['how' => 'paper'])->assertOk();
        $this->revise('buyer', '14', '6')->assertStatus(422)->assertJsonPath('error.code', 'NO_CHANGE');
        $this->revise('buyer', '13', '6', ['reason' => ' '])->assertStatus(422)->assertJsonPath('error.code', 'CHANGE_REASON');
        $changed = $this->order($this->revise('buyer', '13', '6')->assertOk());
        $this->assertSame([2, 'ready', 77_950_000, 1, 82_000_000], [$changed['open']['version'], $changed['open']['state'], $changed['open']['totalMinor'], $changed['sent']['version'], $changed['sent']['totalMinor']]);
        $this->assertSame('14.000', $changed['sent']['lines'][0]['quantity']);
        // Saving again before it is sent stays the same version.
        $this->assertSame(2, $this->order($this->revise('buyer', '12.5', '6')->assertOk())['open']['version']);
        $dropped = $this->order($this->step('buyer', 'drop-change')->assertOk());
        $this->assertSame([null, 1, 'change-dropped'], [$dropped['open'], $dropped['sent']['version'], end($dropped['history'])['action']]);
        $this->revise('buyer', '12', '0')->assertOk();
        $sent = $this->order($this->step('buyer', 'send', ['how' => 'email'])->assertOk());
        $this->assertSame([2, null], [$sent['sent']['version'], $sent['open']]);
        $this->assertSame('replaced', DB::table('purchasing_order_versions')->where('version', 1)->value('state'));
        Mail::assertQueued(PurchaseOrderMail::class, function (PurchaseOrderMail $mail): bool {
            $html = $mail->render();
            // A material that fell to zero is not on the supplier's order.
            return $mail->letter === 'change' && str_contains($html, 'version 2') && str_contains($html, 'النسخة 2') && ! str_contains($html, '10 mm');
        });
    }

    public function test_a_higher_total_goes_back_to_a_director_who_did_not_write_it(): void
    {
        $this->make();
        $this->step('buyer', 'send', ['how' => 'paper'])->assertOk();
        $waiting = $this->order($this->revise('buyer', '15', '6')->assertOk());
        $this->assertSame(['waiting-director', 86_050_000, false], [$waiting['open']['state'], $waiting['open']['totalMinor'], $waiting['canSend']]);
        $this->assertSame(['Synthetic director', 'Synthetic engineerDirector'], $waiting['approvers']);
        $this->step('buyer', 'send', ['how' => 'paper'])->assertForbidden();
        $this->step('buyer', 'decide', ['decision' => 'approve', 'note' => null])->assertForbidden();
        $this->step('director', 'decide', ['decision' => 'send-back', 'note' => ' '])->assertStatus(422);
        $back = $this->order($this->step('director', 'decide', ['decision' => 'send-back', 'note' => 'Ask for 14.5'])->assertOk());
        $this->assertSame(['sent-back', 'Ask for 14.5', false], [$back['open']['state'], $back['open']['decision']['note'], $back['canSend']]);
        // A Director's own dearer change needs another Director.
        $this->revise('engineerDirector', '14.5', '6')->assertOk();
        $this->step('engineerDirector', 'decide', ['decision' => 'approve', 'note' => null])->assertForbidden()->assertJsonPath('error.code', 'OWN_CHANGE');
        $this->step('director', 'decide', ['decision' => 'approve', 'note' => null])->assertOk()->assertJsonPath('data.orders.0.approvedTotalMinor', 84_025_000);
        // Up to the approved total nobody is asked again, whichever way it is reached.
        $this->revise('buyer', '14', '6', ['deliveryMinor' => 3_025_000])->assertOk()->assertJsonPath('data.orders.0.open.state', 'ready');
        $this->revise('buyer', '14', '6', ['deliveryMinor' => 3_025_001])->assertOk()->assertJsonPath('data.orders.0.open.state', 'waiting-director');
    }

    public function test_the_same_rule_holds_before_the_first_sending(): void
    {
        $this->make();
        $this->revise('buyer', '14', '6', ['note' => 'Call the gate first', 'reason' => null])->assertOk()->assertJsonPath('data.orders.0.open.version', 1)->assertJsonPath('data.orders.0.open.state', 'ready');
        $this->revise('buyer', '14', '6', ['reason' => null], 4_050_001)->assertStatus(422)->assertJsonPath('error.code', 'CHANGE_REASON');
        $this->revise('buyer', '14', '6', [], 4_050_001)->assertOk()->assertJsonPath('data.orders.0.open.state', 'waiting-director');
        $this->step('buyer', 'drop-change')->assertForbidden();
    }

    public function test_wrong_values_and_an_old_page_are_refused(): void
    {
        $this->make();
        foreach ([['0', '0'], ['-1', '6'], ['1.2345', '6'], ['x', '6']] as [$a, $b]) {
            $this->revise('buyer', $a, $b)->assertStatus(422);
        }
        foreach ([['deliverBy' => '2027-02-30'], ['deliverTo' => ''], ['deliveryMinor' => -1], ['paymentDays' => 366], ['vat' => '14'], ['lines' => []],
            ['lines' => [['lineId' => self::ORDER_16, 'quantity' => '1', 'unitPriceMinor' => 1], ['lineId' => self::ORDER_16, 'quantity' => '1', 'unitPriceMinor' => 1]]]] as $wrong) {
            $this->revise('buyer', '14', '6', $wrong)->assertStatus(422);
        }
        $this->as('buyer')->postJson($this->orders('/'.self::ORDER.'/commands:cancel'), ['note' => 'Old page', 'recordVersion' => 9])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->step('buyer', 'send', ['how' => 'fax'])->assertStatus(422);
        $this->step('buyer', 'cancel', ['note' => null])->assertStatus(422);
    }

    public function test_the_order_can_be_emailed_again_once_a_day_or_at_once_when_it_failed(): void
    {
        DB::table('purchasing_suppliers')->where('id', self::SUPPLIER)->update(['email' => null]);
        $this->make();
        $this->step('buyer', 'send', ['how' => 'email'])->assertStatus(422)->assertJsonPath('error.code', 'NO_EMAIL');
        $this->step('buyer', 'send', ['how' => 'paper'])->assertOk()->assertJsonPath('data.orders.0.canEmailAgain', false);
        $this->step('buyer', 'email-again')->assertStatus(422)->assertJsonPath('error.code', 'NO_EMAIL');
        Mail::assertNothingOutgoing();
        DB::table('purchasing_suppliers')->where('id', self::SUPPLIER)->update(['email' => 'new@supplier.test']);
        $this->step('buyer', 'email-again')->assertOk()->assertJsonPath('data.orders.0.sent.email', 'new@supplier.test');
        $this->step('buyer', 'email-again')->assertStatus(409)->assertJsonPath('error.code', 'EMAILED_TODAY');
        Mail::assertQueued(PurchaseOrderMail::class, function (PurchaseOrderMail $mail): bool {
            $mail->failed(new RuntimeException('refused'));

            return true;
        });
        $this->as('buyer')->getJson($this->orders())->assertJsonPath('data.orders.0.sent.emailFailed', true)->assertJsonPath('data.orders.0.canEmailAgain', true);
        $this->step('buyer', 'email-again')->assertOk()->assertJsonPath('data.orders.0.sent.emailFailed', false);
        Carbon::setTestNow('2026-12-24T09:00:00Z');
        $this->step('buyer', 'email-again')->assertOk();
    }

    public function test_cancelling_tells_the_supplier_and_frees_the_offer(): void
    {
        $this->make();
        $this->as('buyer')->postJson('/api/v1/contracts/'.self::CONTRACT.'/price-requests/'.self::PRICE_REQUEST.'/commands:cancel', ['note' => 'No', 'recordVersion' => 5])
            ->assertStatus(409)->assertJsonPath('error.code', 'HAS_ORDER');
        $this->as('buyer')->getJson('/api/v1/contracts/'.self::CONTRACT.'/price-requests')->assertJsonPath('data.priceRequests.0.orderNumber', 1)->assertJsonPath('data.priceRequests.0.canCancel', false);
        $this->step('buyer', 'cancel', ['note' => 'Wrong grade'])->assertOk()->assertJsonPath('data.orders.0.status', 'cancelled')->assertJsonPath('data.toOrder.0.priceRequestId', self::PRICE_REQUEST);
        // Never sent, so nobody outside is told.
        Mail::assertNothingOutgoing();
        $second = $this->id();
        $this->make('buyer', $second)->assertCreated()->assertJsonPath('data.orders.0.number', 2);
        $this->step('buyer', 'send', ['how' => 'email'], $second)->assertOk();
        $this->step('buyer', 'cancel', ['note' => 'The site stopped'], $second)->assertOk();
        Mail::assertQueued(PurchaseOrderMail::class, static fn (PurchaseOrderMail $mail): bool => $mail->letter === 'cancel' && str_contains($mail->render(), 'The site stopped')
            && str_contains($mail->render(), 'ألغت شركة') && ! str_contains($mail->render(), '820,000'));
        $this->step('buyer', 'send', ['how' => 'paper'], $second)->assertForbidden();
        $this->as('buyer')->getJson('/api/v1/contracts/'.self::CONTRACT.'/price-requests')->assertJsonPath('data.priceRequests.0.canCancel', true);
    }

    public function test_site_people_see_that_it_was_ordered_and_when_it_comes_but_no_supplier_or_price(): void
    {
        $this->make();
        $line = fn () => $this->as('siteEngineer')->getJson($this->path())->assertOk()->json('data.requests.0.lines.0.buying');
        $this->assertSame(['state' => 'chosen', 'arrivesBy' => '2027-01-08'], $line());
        $this->step('buyer', 'send', ['how' => 'paper']);
        $this->assertSame(['state' => 'ordered', 'arrivesBy' => '2027-01-08'], $line());
        $this->revise('buyer', '14', '6', ['deliverBy' => '2027-01-20'])->assertOk();
        $this->assertSame('2027-01-08', $line()['arrivesBy']);
        $this->step('buyer', 'send', ['how' => 'paper']);
        $this->assertSame('2027-01-20', $line()['arrivesBy']);
        $page = (string) $this->as('siteEngineer')->getJson($this->path())->getContent();
        foreach (['Delta', '4050000', '82000000', 'PO-'] as $private) {
            $this->assertStringNotContainsString($private, $page);
        }
    }

    public function test_the_bell_carries_the_order_number_only(): void
    {
        $this->make();
        $this->step('buyer', 'send', ['how' => 'paper']);
        $this->revise('buyer', '15', '6');
        $bell = fn (string $person) => collect($this->as($person)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->where('kind', 'purchase-order')->values()->all();
        $this->assertSame(['order-change-waiting', 'PO-001'], [$bell('director')[0]['code'], $bell('director')[0]['drawingNumber']]);
        $this->assertStringNotContainsString('Delta', (string) json_encode($bell('director')));
        foreach (['buyer', 'siteManager', 'owner', 'residentEngineer'] as $person) {
            $this->assertSame([], $bell($person));
        }
        $this->step('director', 'decide', ['decision' => 'approve', 'note' => null])->assertOk();
        $this->assertSame([], $bell('director'));
        $this->assertSame('order-change-approved', $bell('buyer')[0]['code']);
    }

    public function test_order_numbers_run_across_the_company(): void
    {
        $this->make();
        DB::table('purchasing_orders')->where('id', self::ORDER)->update(['order_number' => 41, 'status' => 'cancelled']);
        $this->make('director', $this->id())->assertCreated()->assertJsonPath('data.orders.0.number', 42);
    }
}
