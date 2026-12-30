<?php

namespace Tests\Feature\Purchasing;

use App\Modules\Purchasing\Mail\PriceRequestMail;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Testing\TestResponse;

/** Spec 364 parts 4 and 5: asking suppliers for prices, comparing them, choosing one and approving the money. */
final class PriceRequestTest extends PurchasingTestCase
{
    private const DELTA = 'e7000000-0000-4000-8000-000000000061';

    private const NILE = 'e7000000-0000-4000-8000-000000000062';

    private const CAIRO = 'e7000000-0000-4000-8000-000000000063';

    private const NO_EMAIL = 'e7000000-0000-4000-8000-000000000064';

    private const REQUEST = 'e7000000-0000-4000-8000-000000000071';

    private const LINE_16 = 'e7000000-0000-4000-8000-000000000081';

    private const LINE_10 = 'e7000000-0000-4000-8000-000000000082';

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Storage::fake('local');
        foreach ([[self::DELTA, 'Delta Steel', 'delta@supplier.test'], [self::NILE, 'Nile Metals', 'nile@supplier.test'], [self::CAIRO, 'Cairo Iron', 'cairo@supplier.test'], [self::NO_EMAIL, 'Market Shop', null]] as [$id, $name, $email]) {
            $this->supplier($id, $name, $email);
        }
        DB::table('purchasing_material_requests')->insert([
            'id' => self::REQUEST, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT, 'company_id' => self::CONTRACTOR_COMPANY, 'request_number' => 4, 'round' => 1,
            'contract_work_item_id' => self::STEEL, 'item_code' => 'C-06', 'status' => 'approved', 'needed_by' => '2027-01-10', 'place' => 'Block A, 2nd floor', 'over_need' => false,
            'payload_sha256' => str_repeat('a', 64), 'submission_sequence' => 1, 'requested_by_customer_account_id' => self::PEOPLE['siteEngineer'][0], 'submitted_at' => now(),
            'decided_by_customer_account_id' => self::PEOPLE['siteManager'][0], 'decided_at' => now(), 'record_version' => 2, 'created_at' => now(), 'updated_at' => now(),
        ]);
        foreach ([[self::LINE_16, 1, '16 mm', '14.000'], [self::LINE_10, 2, '10 mm', '6.000']] as [$id, $position, $detail, $quantity]) {
            DB::table('purchasing_material_request_lines')->insert([
                'id' => $id, 'request_id' => self::REQUEST, 'position' => $position, 'material' => 'Steel bars', 'detail' => $detail, 'unit' => 'ton', 'quantity' => $quantity, 'need' => null, 'asked_before' => '0.000',
            ]);
        }
        DB::table('purchasing_boq_links')->insert([
            'id' => (string) Str::uuid(), 'contract_id' => self::CONTRACT, 'company_id' => self::CONTRACTOR_COMPANY, 'item_code' => 'C-06', 'rate_item_id' => self::LIBRARY_STEEL,
            'linked_by_customer_account_id' => self::PEOPLE['director'][0], 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function supplier(string $id, string $name, ?string $email, string $companyId = self::CONTRACTOR_COMPANY): void
    {
        DB::table('purchasing_suppliers')->insert([
            'id' => $id, 'company_id' => $companyId, 'name' => $name, 'email' => $email, 'is_active' => true,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function rules(?int $limit, int $suppliers = 3): void
    {
        DB::table('purchasing_rules')->updateOrInsert(['company_id' => self::CONTRACTOR_COMPANY], [
            'buyer_limit_minor' => $limit, 'currency' => 'EGP', 'suppliers_to_ask' => $suppliers, 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function prices(string $rest = ''): string
    {
        return '/api/v1/contracts/'.self::CONTRACT.'/price-requests'.$rest;
    }

    /**
     * @param  list<string>  $suppliers
     * @param  array<string,mixed>  $extra
     */
    private function ask(string $by = 'buyer', array $suppliers = [self::DELTA, self::NILE, self::CAIRO], array $extra = []): TestResponse
    {
        return $this->as($by)->postJson($this->prices(), $extra + [
            'priceRequestId' => (string) Str::uuid(), 'materialRequestId' => self::REQUEST, 'lineIds' => [self::LINE_16, self::LINE_10], 'supplierIds' => $suppliers,
            'answerBy' => '2026-12-28', 'deliverTo' => 'Site gate 2, New Cairo', 'message' => null,
        ]);
    }

    /** @return array<string,mixed> */
    private function current(TestResponse $response, int $index = 0): array
    {
        return $response->json("data.priceRequests.{$index}");
    }

    /**
     * @param  array<string,mixed>  $priceRequest
     * @return array<string,mixed>
     */
    private function offerOf(array $priceRequest, string $supplierId): array
    {
        return collect($priceRequest['offers'])->firstWhere('supplierId', $supplierId);
    }

    /**
     * @param  array<string,mixed>  $priceRequest
     * @param  list<int|null>  $unitPrices
     * @param  array<string,mixed>  $extra
     */
    private function answer(array $priceRequest, string $supplierId, array $unitPrices, int $delivery = 0, array $extra = [], string $by = 'buyer'): TestResponse
    {
        $offer = $this->offerOf($priceRequest, $supplierId);

        return $this->as($by)->putJson($this->prices("/{$priceRequest['id']}/offers/{$offer['id']}"), ['recordVersion' => $priceRequest['recordVersion'], 'offer' => $extra + [
            'declined' => false, 'prices' => array_map(static fn (array $line, ?int $price): array => ['lineId' => $line['id'], 'unitPriceMinor' => $price], $priceRequest['lines'], $unitPrices),
            'deliveryMinor' => $delivery, 'arrivesBy' => '2027-01-08', 'validUntil' => null, 'paymentDays' => 30, 'note' => null,
        ]]);
    }

    /** @param  array<string,mixed>  $priceRequest */
    private function choose(array $priceRequest, string $supplierId, string $by = 'buyer', ?string $notLowest = null, ?string $few = null): TestResponse
    {
        return $this->as($by)->postJson($this->prices("/{$priceRequest['id']}/commands:choose"), [
            'offerId' => $this->offerOf($priceRequest, $supplierId)['id'], 'notLowestReason' => $notLowest, 'fewSuppliersReason' => $few, 'recordVersion' => $priceRequest['recordVersion'],
        ]);
    }

    /** @param  array<string,mixed>  $priceRequest */
    private function decide(array $priceRequest, string $by, string $decision, ?string $note = null): TestResponse
    {
        return $this->as($by)->postJson($this->prices("/{$priceRequest['id']}/commands:decide"), ['decision' => $decision, 'note' => $note, 'recordVersion' => $priceRequest['recordVersion']]);
    }

    /** Three suppliers asked: Delta 820,000.00, Nile 830,000.50, Cairo not yet. @return array<string,mixed> */
    private function twoAnswers(string $by = 'buyer'): array
    {
        $request = $this->current($this->ask($by)->assertCreated());
        $request = $this->current($this->answer($request, self::DELTA, [4_050_000, 4_050_000], 1_000_000, by: $by)->assertOk());

        return $this->current($this->answer($request, self::NILE, [4_150_000, 4_150_000], 50, by: $by)->assertOk());
    }

    public function test_one_press_writes_to_each_supplier_alone_and_tells_them_nothing_private(): void
    {
        DB::table('company_profiles')->insert([
            'company_id' => self::CONTRACTOR_COMPANY, 'name_en' => 'Sahm <Build>', 'name_ar' => 'سهم للمقاولات', 'phone' => '02 000', 'logo_media_type' => 'image/png', 'logo_base64' => base64_encode('png'),
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        $board = $this->as('buyer')->getJson($this->prices())->assertOk()->assertJsonPath('data.toAsk.0.number', 4)->assertJsonPath('data.answersTo', $this->users['buyer']->email);
        $this->assertStringContainsString('no-store', (string) $board->headers->get('Cache-Control'));
        $id = (string) Str::uuid();
        $asked = $this->ask(suppliers: [self::DELTA, self::NILE, self::NO_EMAIL], extra: ['priceRequestId' => $id, 'message' => "Grade B500\nmill certificate"])->assertCreated();
        $asked->assertJsonPath('data.toAsk', [])->assertJsonPath('data.priceRequests.0.number', 1)->assertJsonPath('data.priceRequests.0.neededBy', '2027-01-10')
            ->assertJsonPath('data.priceRequests.0.plannedTotalMinor', 84_000_000)->assertJsonPath('data.priceRequests.0.lines.0.plannedUnitMinor', 4_200_000);
        // The same press sent twice writes to nobody again.
        $this->ask(suppliers: [self::DELTA, self::NILE, self::NO_EMAIL], extra: ['priceRequestId' => $id])->assertOk();
        Mail::assertQueuedCount(2);

        foreach ([['delta@supplier.test', 'Delta Steel', 'Nile'], ['nile@supplier.test', 'Nile Metals', 'Delta']] as [$email, $name, $other]) {
            Mail::assertQueued(PriceRequestMail::class, function (PriceRequestMail $mail) use ($email, $name, $other): bool {
                if (! $mail->hasTo($email)) {
                    return false;
                }
                $html = $mail->render();
                foreach ([$name, 'RFQ-001', 'Steel bars', '16 mm', 'Sahm &lt;Build&gt;', 'سهم للمقاولات', 'Site gate 2, New Cairo', '10 January 2027', '28 December 2026', 'طلب سعر', 'mill certificate', $this->users['buyer']->email] as $needle) {
                    $this->assertStringContainsString($needle, $html);
                }
                // No other supplier, BOQ line, project, need, planned cost or limit.
                foreach ([$other, 'Market', 'C-06', 'Reinforcement', 'Synthetic', 'PR-', '42000', '42,000', '840', 'EGP', 'budget'] as $needle) {
                    $this->assertStringNotContainsString($needle, $html);
                }
                $envelope = $mail->envelope();
                $this->assertSame($this->users['buyer']->email, $envelope->replyTo[0]->address);

                return count($mail->to) === 1 && $mail->cc === [] && $mail->bcc === [];
            });
        }
        // Nothing of it in the activity log the owner company reads.
        $this->assertSame(0, DB::table('site_audits')->count());
    }

    public function test_a_material_is_asked_for_once_and_only_from_an_approved_request_and_suppliers_in_use(): void
    {
        $this->ask(extra: ['answerBy' => '2026-12-22'])->assertUnprocessable();
        $this->ask(extra: ['supplierIds' => []])->assertUnprocessable();
        $this->ask(extra: ['deliverTo' => ' '])->assertUnprocessable();
        $this->ask(extra: ['lineIds' => [(string) Str::uuid()]])->assertUnprocessable();
        $foreign = (string) Str::uuid();
        $this->supplier($foreign, 'Owner Supplier', 'x@supplier.test', self::OWNER_COMPANY);
        $this->ask(suppliers: [$foreign])->assertUnprocessable();
        DB::table('purchasing_suppliers')->where('id', self::CAIRO)->update(['is_active' => false]);
        $this->ask()->assertUnprocessable();
        DB::table('purchasing_material_requests')->where('id', self::REQUEST)->update(['status' => 'waiting-manager']);
        $this->ask(suppliers: [self::DELTA])->assertUnprocessable();
        DB::table('purchasing_material_requests')->where('id', self::REQUEST)->update(['status' => 'approved']);
        Mail::assertNothingQueued();

        $first = $this->ask(suppliers: [self::DELTA], extra: ['lineIds' => [self::LINE_16]])->assertCreated();
        $first->assertJsonPath('data.toAsk.0.lines.0.id', self::LINE_10)->assertJsonCount(1, 'data.toAsk.0.lines');
        $this->ask(suppliers: [self::NILE])->assertConflict()->assertJsonPath('error.code', 'ALREADY_ASKED');
        $this->ask(suppliers: [self::NILE], extra: ['lineIds' => [self::LINE_10]])->assertCreated()->assertJsonPath('data.priceRequests.0.number', 2);

        // Cancelled with a reason, its material can be asked for again.
        $cancel = fn (?string $note): TestResponse => $this->as('buyer')->postJson($this->prices('/'.$this->current($first)['id'].'/commands:cancel'), ['note' => $note, 'recordVersion' => 1]);
        $cancel(null)->assertUnprocessable();
        $cancel('Wrong size')->assertOk()->assertJsonPath('data.toAsk.0.lines.0.id', self::LINE_16)->assertJsonPath('data.priceRequests.1.status', 'cancelled');
        $this->ask(suppliers: [self::NILE], extra: ['lineIds' => [self::LINE_16]])->assertCreated()->assertJsonPath('data.priceRequests.0.number', 3);
    }

    public function test_reminders_go_once_a_day_to_those_who_did_not_answer_and_a_failed_email_shows(): void
    {
        $request = $this->current($this->ask(suppliers: [self::DELTA, self::NILE, self::NO_EMAIL])->assertCreated());
        $remind = fn (array $current, string $day = '2026-12-30'): TestResponse => $this->as('buyer')->postJson($this->prices("/{$current['id']}/commands:remind"), ['answerBy' => $day, 'recordVersion' => $current['recordVersion']]);
        $remind($request)->assertConflict()->assertJsonPath('error.code', 'NOBODY_TO_REMIND');
        $request = $this->current($this->answer($request, self::DELTA, [4_000_000, 4_000_000])->assertOk());

        Carbon::setTestNow('2026-12-24T09:00:00Z');
        $remind($request, '2026-12-23')->assertUnprocessable();
        $reminded = $this->current($remind($request)->assertOk()->assertJsonPath('data.priceRequests.0.answerBy', '2026-12-30')->assertJsonPath('data.priceRequests.0.canRemind', false));
        $this->assertSame(1, $this->offerOf($reminded, self::NILE)['reminders']);
        $this->assertSame(0, $this->offerOf($reminded, self::NO_EMAIL)['reminders']);
        Mail::assertQueued(PriceRequestMail::class, static fn (PriceRequestMail $mail): bool => $mail->reminder && $mail->hasTo('nile@supplier.test') && str_contains($mail->render(), 'تذكير') && str_contains($mail->render(), '30 December 2026'));
        Mail::assertQueuedCount(3);
        $remind($reminded)->assertConflict();

        (new PriceRequestMail($this->offerOf($reminded, self::NILE)['id'], self::CONTRACTOR_COMPANY, 'x', 'x', [], '2027-01-01', '2027-01-01', 'x', null, 'x@x.test', true))->failed(new \RuntimeException('no'));
        $this->assertTrue($this->offerOf($this->current($this->as('buyer')->getJson($this->prices())), self::NILE)['emailFailed']);

        $added = $this->as('director')->postJson($this->prices("/{$request['id']}/commands:add-suppliers"), ['supplierIds' => [self::CAIRO], 'recordVersion' => $reminded['recordVersion']])->assertOk();
        $this->assertCount(4, $this->current($added)['offers']);
        $this->as('director')->postJson($this->prices("/{$request['id']}/commands:add-suppliers"), ['supplierIds' => [self::CAIRO], 'recordVersion' => $this->current($added)['recordVersion']])->assertUnprocessable();
    }

    public function test_offers_are_added_up_to_the_piastre_and_an_incomplete_one_is_never_the_lowest(): void
    {
        DB::table('purchasing_material_request_lines')->where('id', self::LINE_10)->update(['quantity' => '0.333']);
        $request = $this->current($this->ask()->assertCreated());
        // 14 × 100.01 + 0.333 × 100.05 (33.31665, rounded) + 5.00 delivery
        $answered = $this->current($this->answer($request, self::DELTA, [10_001, 10_005], 500)->assertOk());
        $this->assertSame(140_014 + 3_332 + 500, $this->offerOf($answered, self::DELTA)['totalMinor']);
        $partial = $this->current($this->answer($answered, self::NILE, [1, null])->assertOk());
        $this->assertNull($this->offerOf($partial, self::NILE)['totalMinor']);
        $this->assertSame(143_846, $partial['lowestTotalMinor']);
        $this->choose($partial, self::NILE)->assertUnprocessable();
        $this->choose($partial, self::CAIRO)->assertUnprocessable();

        $this->answer($partial, self::CAIRO, [null, null])->assertUnprocessable();
        $this->answer($partial, self::CAIRO, [-1, 5])->assertUnprocessable();
        $this->answer($partial, self::CAIRO, [0, 5])->assertUnprocessable();
        $this->answer($partial, self::CAIRO, [5, 5], extra: ['arrivesBy' => 'soon'])->assertUnprocessable();
        $this->answer($partial, self::CAIRO, [5, 5], extra: ['taxMinor' => 5])->assertUnprocessable();
        $this->answer($answered, self::CAIRO, [5, 5])->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $declined = $this->current($this->answer($partial, self::NILE, [1, 1], extra: ['declined' => true, 'note' => 'No stock'])->assertOk());
        $this->assertSame(['declined', 'No stock', null], [$this->offerOf($declined, self::NILE)['state'], $this->offerOf($declined, self::NILE)['note'], $this->offerOf($declined, self::NILE)['deliveryMinor']]);
        $this->assertSame([null, null], array_column($this->offerOf($declined, self::NILE)['prices'], 'unitPriceMinor'));
    }

    public function test_above_the_limit_a_director_approves_and_nobody_approves_their_own_choice(): void
    {
        $request = $this->twoAnswers();
        $this->assertSame([82_000_000, 83_000_050], [$this->offerOf($request, self::DELTA)['totalMinor'], $this->offerOf($request, self::NILE)['totalMinor']]);
        $this->choose($request, self::NILE)->assertUnprocessable()->assertJsonPath('error.code', 'NOT_LOWEST_REASON');
        // No limit is set, so even the smallest order goes to the Director.
        $waiting = $this->current($this->choose($request, self::NILE, notLowest: 'Arrives two days earlier')->assertOk()->assertJsonPath('data.priceRequests.0.status', 'waiting-director'));
        $this->assertSame([83_000_050, 82_000_000, null, 'Arrives two days earlier', null], [
            $waiting['choice']['totalMinor'], $waiting['choice']['lowestTotalMinor'], $waiting['choice']['limitMinor'], $waiting['choice']['notLowestReason'], $waiting['choice']['fewSuppliersReason'],
        ]);
        $this->assertFalse($waiting['canDecide']);
        $this->assertSame(['Synthetic director', 'Synthetic engineerDirector'], $waiting['approvers']);
        $this->answer($waiting, self::DELTA, [1, 1])->assertForbidden();
        $this->decide($waiting, 'buyer', 'approve')->assertForbidden();

        $bell = fn (string $who): array => collect($this->as($who)->getJson('/api/v1/me/notifications')->assertOk()->json('data.items'))->where('kind', 'price-request')->pluck('code', 'drawingNumber')->all();
        $this->assertSame(['RFQ-001' => 'price-choice-waiting'], $bell('director'));
        $this->assertSame([], $bell('buyer') + $bell('siteManager') + $bell('siteEngineer') + $bell('owner') + $bell('residentEngineer'));

        $this->decide($waiting, 'director', 'send-back')->assertUnprocessable();
        $back = $this->current($this->decide($waiting, 'director', 'send-back', 'Ask Cairo again')->assertOk());
        $this->assertSame(['asking', null, 'sent-back', 'Ask Cairo again'], [$back['status'], $back['choice'], $back['decision']['result'], $back['decision']['note']]);
        $this->assertSame(['RFQ-001' => 'price-choice-sent-back'], $bell('buyer'));

        // A Director who chooses needs another Director.
        $own = $this->current($this->choose($back, self::DELTA, 'director')->assertOk());
        $this->assertSame(['Synthetic engineerDirector'], $own['approvers']);
        $this->decide($own, 'director', 'approve')->assertForbidden()->assertJsonPath('error.code', 'OWN_CHOICE');
        $this->decide(['recordVersion' => 1] + $own, 'engineerDirector', 'approve')->assertConflict();
        $done = $this->current($this->decide($own, 'engineerDirector', 'approve')->assertOk());
        $this->assertSame(['chosen', 'approved', 'Synthetic engineerDirector'], [$done['status'], $done['decision']['result'], $done['decision']['by']]);
        $this->assertSame(['RFQ-001' => 'price-choice-approved'], $bell('director'));
        $this->assertSame(['asked', 'price-typed', 'price-typed', 'chosen-for-approval', 'sent-back', 'chosen-for-approval', 'approved'], array_column($done['history'], 'action'));
    }

    public function test_the_buyer_chooses_alone_up_to_the_limit_and_cutting_a_request_in_pieces_does_not_help(): void
    {
        $this->rules(60_000_000);
        // Within the limit one supplier is enough and no reason is asked for.
        $first = $this->current($this->ask(suppliers: [self::DELTA], extra: ['lineIds' => [self::LINE_16]])->assertCreated());
        $first = $this->current($this->answer($first, self::DELTA, [4_000_000])->assertOk());
        $this->current($this->choose($first, self::DELTA)->assertOk()->assertJsonPath('data.priceRequests.0.status', 'chosen')->assertJsonPath('data.priceRequests.0.approvers', []));

        // 240,000 alone is under 600,000, but 560,000 is already chosen for the same request.
        $second = $this->current($this->ask(suppliers: [self::DELTA], extra: ['lineIds' => [self::LINE_10]])->assertCreated());
        $second = $this->current($this->answer($second, self::DELTA, [4_000_000])->assertOk());
        $this->assertSame(56_000_000, $second['chosenBeforeMinor']);
        $this->choose($second, self::DELTA)->assertUnprocessable()->assertJsonPath('error.code', 'FEW_SUPPLIERS_REASON');
        $this->choose($second, self::DELTA, few: 'The only mill with 10 mm')->assertOk()->assertJsonPath('data.priceRequests.0.status', 'waiting-director')
            ->assertJsonPath('data.priceRequests.0.choice.fewSuppliersReason', 'The only mill with 10 mm');
    }

    public function test_exactly_the_limit_is_within_it(): void
    {
        $this->rules(82_000_000);
        $this->choose($this->twoAnswers(), self::DELTA)->assertOk()->assertJsonPath('data.priceRequests.0.status', 'chosen');
    }

    public function test_site_sees_how_far_buying_is_but_no_supplier_and_no_price(): void
    {
        $this->rules(900_000_000);
        $request = $this->twoAnswers();
        $line = fn (string $who): ?array => $this->as($who)->getJson($this->path())->assertOk()->json('data.requests.0.lines.0.buying');
        $this->assertSame(['state' => 'asking', 'arrivesBy' => null], $line('siteEngineer'));
        $this->choose($request, self::DELTA)->assertOk();
        $this->assertSame(['state' => 'chosen', 'arrivesBy' => '2027-01-08'], $line('siteManager'));
        $page = (string) $this->as('siteManager')->getJson($this->path())->getContent();
        foreach (['Delta', 'Nile', 'supplier.test', '4050000', '82000000', 'RFQ', 'Minor'] as $private) {
            $this->assertStringNotContainsString($private, $page);
        }
        $cancel = fn (): TestResponse => $this->as('siteManager')->postJson($this->path('/'.self::REQUEST.'/commands:cancel'), ['note' => 'Not needed', 'recordVersion' => 2]);
        $cancel()->assertConflict()->assertJsonPath('error.code', 'HAS_PRICE_REQUEST');
        $this->as('buyer')->postJson($this->prices("/{$request['id']}/commands:cancel"), ['note' => 'Not needed', 'recordVersion' => $request['recordVersion'] + 1])->assertOk();
        $this->assertNull($line('siteEngineer'));
        $cancel()->assertOk();
    }

    public function test_the_offer_file_opens_for_the_company_buyers_only(): void
    {
        $request = $this->twoAnswers();
        $offer = $this->offerOf($request, self::DELTA)['id'];
        $path = $this->prices("/{$request['id']}/offers/{$offer}/file");
        $send = fn (string $who, UploadedFile $file, string $key): TestResponse => $this->as($who)->withHeaders(['Accept' => 'application/json'])->post($path, ['commandId' => $key, 'file' => $file]);
        $pdf = static fn (string $name, string $text): UploadedFile => UploadedFile::fake()->createWithContent($name, "%PDF-1.4\n{$text}\n%%EOF");
        [$first, $second] = [(string) Str::uuid(), (string) Str::uuid()];
        $this->as('buyer')->getJson($path)->assertNotFound();
        $send('buyer', UploadedFile::fake()->createWithContent('offer.html', '<script>1</script>'), $first)->assertUnprocessable();
        $send('siteManager', $pdf('offer.pdf', 'one'), $first)->assertNotFound();
        $attached = $send('buyer', $pdf('offer.pdf', 'one'), $first)->assertOk();
        $this->assertSame('offer.pdf', $this->offerOf($this->current($attached), self::DELTA)['fileName']);
        $send('buyer', $pdf('offer.pdf', 'one'), $first)->assertOk();
        $send('buyer', $pdf('offer 2.pdf', 'two'), $second)->assertOk();
        $this->assertSame(2, DB::table('controlled_file_versions')->where('owning_record_type', 'purchasing-offer')->count());
        // No contract scope: contract-wide readers of the owner and consultant cannot reach it.
        $this->assertSame([null], DB::table('controlled_file_versions')->where('owning_record_type', 'purchasing-offer')->distinct()->pluck('scope_contract_id')->all());

        $opened = $this->as('director')->get($path)->assertOk()->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('attachment', (string) $opened->headers->get('Content-Disposition'));
        $this->assertStringContainsString('two', $opened->streamedContent());
        foreach (['owner', 'residentEngineer', 'siteManager', 'siteEngineer', 'documentController', 'colleague'] as $who) {
            $this->as($who)->getJson($path)->assertNotFound();
        }
        $this->as('buyer')->getJson($this->prices("/{$request['id']}/offers/".$this->offerOf($request, self::NILE)['id'].'/file'))->assertNotFound();
    }

    public function test_nobody_else_learns_that_a_price_request_exists(): void
    {
        $request = $this->twoAnswers();
        $offer = $this->offerOf($request, self::DELTA)['id'];
        $body = ['recordVersion' => $request['recordVersion']];
        foreach (['owner', 'residentEngineer', 'siteManager', 'siteEngineer', 'documentController', 'colleague'] as $who) {
            $this->as($who)->getJson($this->prices())->assertNotFound();
            $this->ask($who)->assertNotFound();
            $this->answer($request, self::DELTA, [1, 1], by: $who)->assertNotFound();
            $this->choose($request, self::DELTA, $who)->assertNotFound();
            $this->decide($request, $who, 'approve')->assertNotFound();
            $this->as($who)->postJson($this->prices("/{$request['id']}/commands:remind"), $body + ['answerBy' => '2026-12-30'])->assertNotFound();
            $this->as($who)->postJson($this->prices("/{$request['id']}/commands:add-suppliers"), $body + ['supplierIds' => [self::CAIRO]])->assertNotFound();
            $this->as($who)->postJson($this->prices("/{$request['id']}/commands:cancel"), $body + ['note' => 'x'])->assertNotFound();
        }
        $this->assertSame($request, $this->current($this->as('buyer')->getJson($this->prices())));
        $this->as('buyer')->putJson($this->prices('/'.Str::uuid()."/offers/{$offer}"), $body + ['offer' => []])->assertNotFound();
    }
}
