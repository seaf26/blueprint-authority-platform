<?php

namespace Tests\Feature\Tender;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Projects\Models\Project;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use App\Modules\Tender\BoqSheet\BoqPricedWorkbook;
use App\Modules\Tender\BoqSheet\TenderBoqComparison;
use App\Modules\Tender\BoqSheet\TenderBoqPricing;
use App\Modules\Tender\Services\Assistant\ReviewOpenedBidPrices;
use App\Modules\Tender\Services\TenderFinancialEnvelopeCipher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;
use ZipArchive;

/** Spec 358 part 2: a bidder prices the tender's BOQ sheet and seals it as the financial envelope. */
final class TenderBoqPricingTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = 'a1000000-0000-4000-8000-000000000001';

    private const CONTRACTOR = 'a1000000-0000-4000-8000-000000000002';

    private const PROJECT = 'a1000000-0000-4000-8000-000000000003';

    private const TENDER = 'a1000000-0000-4000-8000-000000000004';

    private const OWNER_ACCOUNT = 'a1000000-0000-4000-8000-000000000005';

    private const CONTRACTOR_ACCOUNT = 'a1000000-0000-4000-8000-000000000006';

    private const REGISTRATION = 'a1000000-0000-4000-8000-000000000007';

    private const ATTEMPT = 'a1000000-0000-4000-8000-000000000008';

    private const ITEM = 'b1000000-0000-4000-8000-000000000001';

    private const ITEM_TWO = 'b1000000-0000-4000-8000-000000000002';

    private const PROVISIONAL = 'b1000000-0000-4000-8000-000000000003';

    private const RATE_ONLY = 'b1000000-0000-4000-8000-000000000004';

    private const PATH = '/api/v1/tenders/'.self::TENDER.'/my-bid/boq-prices';

    private User $bidder;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();
        config(['tender.financial_envelope_key' => base64_encode(str_repeat('T', 32))]);
        Storage::fake('local');
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic Owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $owner = User::factory()->create();
        $this->owner = $owner;
        $this->bidder = User::factory()->create();
        CustomerAccount::query()->create(['id' => self::OWNER_ACCOUNT, 'company_id' => self::OWNER, 'label' => 'Owner', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::OWNER_ACCOUNT, 'user_id' => $owner->id]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Bidder', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::CONTRACTOR_ACCOUNT, 'user_id' => $this->bidder->id]);
        Project::query()->create(['id' => self::PROJECT, 'label' => 'Synthetic Tender Documents', 'owner_company_id' => self::OWNER, 'creator_customer_user_id' => $owner->id, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => ['fixture:tender-doc-read:v1']]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'role_id' => 'contractor-estimator', 'permission_ids' => ['tender.documents.read', 'tender.bid.submit'], 'context' => [], 'restrictions' => ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['published']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
        $this->seedTender();
        $this->seedSheet();
        Passport::actingAs($this->bidder);
    }

    public function test_bidder_reads_the_published_sheet_and_others_get_not_found(): void
    {
        $this->getJson(self::PATH)->assertOk()
            ->assertJsonPath('data.sheet.title', 'مقايسة الأعمال')
            ->assertJsonPath('data.sheet.sections.0.lines.0.id', self::ITEM)
            ->assertJsonPath('data.recordVersion', 0)
            ->assertJsonPath('data.total', '50000.00')
            ->assertJsonPath('data.missingLineIds', [self::ITEM, self::ITEM_TWO])
            ->assertJsonPath('data.sealedFinancialEnvelopeId', null);

        Passport::actingAs($this->owner);
        $this->getJson(self::PATH)->assertNotFound()->assertJsonPath('error.code', 'NOT_FOUND');

        Passport::actingAs($this->bidder);
        DB::table('tender_boq_sheets')->delete();
        $this->getJson(self::PATH)->assertNotFound()->assertJsonPath('error.code', 'BOQ_SHEET_NOT_USED');
    }

    public function test_boq_title_is_shown_to_the_registered_bidder_and_owner_only(): void
    {
        $path = '/api/v1/tenders/'.self::TENDER.'/boq-title';
        $this->getJson($path)->assertOk()->assertJsonPath('data.boqTitle', 'مقايسة الأعمال');

        // A bidder never gets the list of companies registered on the tender.
        $this->getJson($path)->assertJsonMissingPath('data.companies');

        Passport::actingAs($this->owner);
        $owned = $this->getJson($path)->assertOk()->assertJsonPath('data.boqTitle', 'مقايسة الأعمال');
        $registered = DB::table('tender_registrations')->where('tender_package_id', self::TENDER)->pluck('company_id')->all();
        self::assertNotEmpty($registered);
        foreach ($registered as $companyId) {
            $owned->assertJsonPath('data.companies.'.$companyId, DB::table('companies')->where('id', $companyId)->value('label'));
        }

        Passport::actingAs($this->bidder);
        DB::table('tender_boq_sheets')->delete();
        $this->getJson($path)->assertOk()->assertJsonPath('data.boqTitle', 'synthetic');

        Passport::actingAs(User::factory()->create());
        $this->getJson($path)->assertNotFound();
    }

    public function test_contractor_reads_the_summary_before_registering_without_lines_or_prices(): void
    {
        $path = '/api/v1/tenders/'.self::TENDER.'/summary';
        DB::table('tender_package_penalty_texts')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'proposed_text' => '18 months', 'created_at' => now()]);
        DB::table('tender_registrations')->where('tender_package_id', self::TENDER)->update(['company_id' => self::OWNER]); // the bidder has not registered

        $summary = $this->getJson($path)->assertOk()
            ->assertJsonPath('data.boqTitle', 'مقايسة الأعمال')
            ->assertJsonPath('data.workParts', ['أعمال الخرسانة', 'Other'])
            ->assertJsonPath('data.conditions', '18 months')
            ->assertJsonPath('data.ownerCompany', DB::table('companies')->where('id', self::OWNER)->value('label'));
        // The bidder's page uses this to close the question box.
        self::assertArrayHasKey('questionsCloseAt', $summary->json('data'));
        foreach (['خرسانة عادية', 'quantity', '50000'] as $hidden) {
            self::assertStringNotContainsString($hidden, json_encode($summary->json(), JSON_UNESCAPED_UNICODE));
        }

        DB::table('tender_access_settings')->insert(['tender_package_id' => self::TENDER, 'visibility' => 'invited', 'set_by_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(), 'updated_at' => now()]);
        $this->getJson($path)->assertNotFound();

        Passport::actingAs(User::factory()->create());
        $this->getJson($path)->assertNotFound();
    }

    public function test_rates_are_saved_encrypted_and_totals_follow_the_rate(): void
    {
        $saved = $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '1,0', self::RATE_ONLY => '30'], 'recordVersion' => 0]);
        $saved->assertUnprocessable();

        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.50', self::RATE_ONLY => '30'], 'recordVersion' => 0])->assertOk()
            ->assertJsonPath('data.recordVersion', 1)
            ->assertJsonPath('data.rates.'.self::ITEM, '125.5')
            ->assertJsonPath('data.total', '51255.00')
            ->assertJsonPath('data.missingLineIds', [self::ITEM_TWO]);
        $stored = (string) DB::table('tender_bid_boq_price_drafts')->value('rates_encrypted');
        self::assertStringNotContainsString('125.5', $stored);

        $this->putJson(self::PATH, ['rates' => [self::ITEM => '1'], 'recordVersion' => 0])->assertStatus(409)->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $this->putJson(self::PATH, ['rates' => [self::PROVISIONAL => '1'], 'recordVersion' => 1])->assertUnprocessable();
        $this->putJson(self::PATH, ['rates' => [(string) Str::uuid() => '1'], 'recordVersion' => 1])->assertUnprocessable();
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '-1'], 'recordVersion' => 1])->assertUnprocessable();
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '1.234'], 'recordVersion' => 1])->assertUnprocessable();
        // 2.5 × 0.33 = 0.825, rounded half up to 0.83.
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '0.33'], 'recordVersion' => 1])->assertOk()
            ->assertJsonPath('data.total', '51255.83')->assertJsonPath('data.missingLineIds', []);
    }

    public function test_library_fill_offers_own_cost_only_for_the_same_work_and_unit(): void
    {
        $item = fn (string $company, string $code, string $description, string $unit, float $cost): array => [
            'id' => (string) Str::uuid(), 'company_id' => $company, 'code' => $code, 'description' => $description, 'unit' => $unit,
            'parts' => json_encode([['kind' => 'material', 'name' => 'Part', 'unit' => $unit, 'quantity' => 1, 'wastePct' => 0, 'unitCost' => $cost]], JSON_THROW_ON_ERROR),
            'record_version' => 1, 'created_by_account_id' => self::CONTRACTOR_ACCOUNT, 'updated_by_account_id' => self::CONTRACTOR_ACCOUNT,
            'created_at' => now(), 'updated_at' => now(),
        ];
        DB::table('company_rate_items')->insert([
            $item(self::CONTRACTOR, 'C-1', 'توريد وتركيب الخرسانة العادية', 'م3', 900),
            $item(self::CONTRACTOR, 'C-2', 'عزل', 'م', 40),
            $item(self::CONTRACTOR, 'C-3', 'Extra excavation in rock', 'm3', 70),
            $item(self::OWNER, 'O-1', 'عزل', 'م2', 1),
        ]);

        $found = $this->getJson(self::PATH.'/library-matches')->assertOk()->assertJsonPath('data.libraryItems', 3);
        $matches = collect($found->json('data.matches'))->keyBy('lineId');
        self::assertSame('C-1', $matches[self::ITEM]['code']);
        self::assertSame('exact', $matches[self::ITEM]['confidence']);
        self::assertEquals(900, $matches[self::ITEM]['cost']);
        // Another company's item never shows, and the same words with another unit do not match.
        self::assertFalse($matches->has(self::ITEM_TWO));
        self::assertFalse($matches->has(self::PROVISIONAL));
        self::assertSame('close', $matches[self::RATE_ONLY]['confidence']);
        self::assertSame(0, DB::table('tender_bid_boq_price_drafts')->count());

        Passport::actingAs($this->owner);
        $this->getJson(self::PATH.'/library-matches')->assertNotFound();
    }

    public function test_seal_names_missing_rates_then_seals_the_priced_excel_and_submits(): void
    {
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5'], 'recordVersion' => 0])->assertOk();
        $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-001', 'recordVersion' => 1])
            ->assertUnprocessable()->assertJsonPath('error.code', 'BOQ_RATES_MISSING')
            ->assertJsonPath('error.missingLineIds', [self::ITEM_TWO]);
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 0);

        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '40'], 'recordVersion' => 1])->assertOk();
        $sealed = $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-002', 'recordVersion' => 2])->assertOk();
        $envelopeId = $sealed->json('data.sealedFinancialEnvelopeId');
        self::assertIsString($envelopeId);
        $sealed->assertJsonPath('data.total', '51355.00');

        $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-003', 'recordVersion' => 2])->assertOk()
            ->assertJsonPath('data.sealedFinancialEnvelopeId', $envelopeId);
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '1'], 'recordVersion' => 2])->assertStatus(409)->assertJsonPath('error.code', 'BOQ_PRICES_SEALED');
        $this->assertDatabaseCount('tender_bid_draft_financial_envelopes', 1);

        $row = DB::table('tender_bid_draft_financial_envelopes')->where('id', $envelopeId)->first();
        $bytes = app(TenderFinancialEnvelopeCipher::class)->open(
            (string) $row->ciphertext, (string) $row->nonce, (string) $row->authentication_tag, self::TENDER, self::PROJECT,
            self::CONTRACTOR, (string) $row->draft_id, self::REGISTRATION,
        );
        $path = (string) tempnam(sys_get_temp_dir(), 'boqtest');
        file_put_contents($path, $bytes);
        $zip = new ZipArchive;
        self::assertTrue($zip->open($path) === true);
        $sheet = (string) $zip->getFromName('xl/worksheets/sheet1.xml');
        $zip->close();
        @unlink($path);
        self::assertNotFalse(simplexml_load_string($sheet), 'The priced sheet must be well-formed XML.');
        self::assertStringContainsString('rightToLeft="1"', $sheet);
        self::assertStringContainsString('<v>125.5</v>', $sheet);
        self::assertStringContainsString('<v>1255.00</v>', $sheet);
        self::assertStringContainsString('<v>51355.00</v>', $sheet);
        self::assertStringContainsString(self::ITEM, $sheet);

        $technical = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical',
            'file' => UploadedFile::fake()->createWithContent('technical.pdf', 'private technical bid evidence'),
        ], ['Idempotency-Key' => 'boq-technical-001'])->assertCreated()->json('data.file_version_id');
        $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $envelopeId,
        ], ['Idempotency-Key' => 'boq-submit-001'])->assertAccepted();
    }

    public function test_after_opening_the_chair_and_procurement_manager_see_every_line_and_members_see_totals(): void
    {
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '40', self::RATE_ONLY => '30'], 'recordVersion' => 0])->assertOk();
        $envelope = $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-open', 'recordVersion' => 1])->assertOk()->json('data.sealedFinancialEnvelopeId');
        $bidId = $this->submitBid($envelope, 'open');
        [$chair, $member, $procurement] = $this->seedCommittee();
        $comparison = '/api/v1/tenders/'.self::TENDER.'/opening-session/boq-comparison';

        Passport::actingAs($chair);
        $this->getJson($comparison)->assertStatus(409)->assertJsonPath('error.code', 'NOT_OPENED');
        $this->openSession($bidId, $envelope);

        $this->getJson($comparison)->assertOk()
            ->assertJsonPath('data.viewer.lineByLine', true)
            ->assertJsonPath('data.currency', 'EGP')
            ->assertJsonPath('data.sheet.sections.0.lines.0.id', self::ITEM)
            ->assertJsonPath('data.bids.0.status', 'priced')
            ->assertJsonPath('data.bids.0.total', '51355.00')
            ->assertJsonPath('data.bids.0.totalMinor', 5135500)
            ->assertJsonPath('data.bids.0.flagCount', 0)
            ->assertJsonPath('data.bids.0.lines.'.self::ITEM.'.amount', '1255.00')
            ->assertJsonPath('data.bids.0.lines.'.self::RATE_ONLY.'.rate', '30')
            ->assertJsonPath('data.bids.0.sections.c1000000-0000-4000-8000-000000000001', '1355.00')
            ->assertJsonPath('data.bids.0.emptyLines', 0)
            ->assertJsonPath('data.bids.0.adjustedTotal', '51355.00');
        $this->assertDatabaseCount('tender_price_access_audits', 1);

        // The contract draft starts from the awarded bid's sealed lines and rates (owner request 19 Dec 2026).
        $awarded = app(\App\Modules\Tender\BoqSheet\TenderBoqComparison::class)->awardedBidLines(self::TENDER, $bidId);
        $this->assertNotNull($awarded);
        $this->assertSame(self::ITEM, $awarded['sections'][0]['lines'][0]['id']);
        $this->assertSame('125.5', rtrim(rtrim($awarded['rates'][self::ITEM], '0'), '.'));
        $this->assertSame('40', rtrim(rtrim(str_contains($awarded['rates'][self::ITEM_TWO], '.') ? $awarded['rates'][self::ITEM_TWO] : $awarded['rates'][self::ITEM_TWO].'.', '0'), '.'));
        $this->assertNull(app(\App\Modules\Tender\BoqSheet\TenderBoqComparison::class)->awardedBidLines(self::TENDER, '00000000-0000-4000-8000-000000000000'));

        Passport::actingAs($member);
        $this->getJson($comparison)->assertOk()
            ->assertJsonPath('data.viewer.lineByLine', true)
            ->assertJsonPath('data.sheet.sections.0.lines.0.id', self::ITEM)
            ->assertJsonPath('data.bids.0.total', '51355.00')
            ->assertJsonPath('data.bids.0.lines.'.self::ITEM.'.amount', '1255.00');

        Passport::actingAs($procurement);
        $this->getJson($comparison)->assertOk()->assertJsonPath('data.viewer.lineByLine', true);
        $this->assertDatabaseCount('tender_price_access_audits', 3);

        Passport::actingAs($this->bidder);
        $this->getJson($comparison)->assertNotFound();
    }

    public function test_empty_lines_are_priced_at_the_average_of_the_other_bids(): void
    {
        $issued = [['id' => 's1', 'lines' => [
            ['id' => 'a', 'kind' => 'item', 'quantity' => '10'],
            ['id' => 'b', 'kind' => 'item', 'quantity' => '4'],
            ['id' => 'c', 'kind' => 'rateOnly', 'quantity' => null],
            ['id' => 'd', 'kind' => 'provisional', 'quantity' => null],
        ]]];
        $bid = static fn (string $total, array $rates): array => [
            'status' => 'priced', 'total' => $total,
            'lines' => (object) array_map(static fn (?string $rate): array => ['rate' => $rate], $rates),
        ];
        $result = TenderBoqComparison::withEmptyLineFigures([
            $bid('100.00', ['a' => '10', 'b' => null, 'c' => null, 'd' => null]),
            $bid('300.00', ['a' => '20', 'b' => '5', 'c' => '7', 'd' => null]),
            $bid('400.00', ['a' => '30', 'b' => '8', 'c' => null, 'd' => null]),
            ['status' => 'unreadable'],
        ], $issued);

        // Line b at (5+8)/2 = 6.5 x 4; the rate-only line is counted, never added; the provisional sum is not empty.
        self::assertSame(2, $result[0]['emptyLines']);
        self::assertSame(1, $result[0]['notAddedLines']);
        self::assertSame('126.00', $result[0]['adjustedTotal']);
        self::assertSame(['s1' => 2], (array) $result[0]['emptyBySection']);
        self::assertSame(0, $result[1]['emptyLines']);
        self::assertSame('300.00', $result[1]['adjustedTotal']);
        self::assertArrayNotHasKey('emptyLines', $result[3]);
    }

    public function test_an_uploaded_priced_excel_is_read_with_the_rate_winning_and_doubts_flagged(): void
    {
        $priced = TenderBoqPricing::priceSections(json_decode((string) DB::table('tender_boq_sheets')->value('issued_sections'), true), [self::ITEM => '125.5', self::ITEM_TWO => '40']);
        // The bidder typed a wrong amount on the first line and changed the second line's quantity.
        $priced['sections'][0]['lines'][0]['amount'] = '9999.00';
        $priced['sections'][0]['lines'][1]['quantity'] = '3';
        $bytes = BoqPricedWorkbook::bytes(['title' => 'x', 'currency' => 'EGP', 'rtl' => false] + $priced, array_fill_keys(
            ['sheetName', 'currency', 'no', 'description', 'unit', 'quantity', 'rate', 'amount', 'lineId', 'kind', 'sectionTotal', 'grandTotal'], 'Label',
        ));
        self::assertNotNull(BoqPricedWorkbook::read($bytes, [self::ITEM]));
        $envelope = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'financial', 'file' => UploadedFile::fake()->createWithContent('priced.xlsx', $bytes),
        ], ['Idempotency-Key' => 'boq-financial-upload'])->assertCreated()->json('data.financial_envelope_id');
        $bidId = $this->submitBid($envelope, 'upload');
        [$chair] = $this->seedCommittee();
        $this->openSession($bidId, $envelope);

        Passport::actingAs($chair);
        $response = $this->getJson('/api/v1/tenders/'.self::TENDER.'/opening-session/boq-comparison')->assertOk()
            ->assertJsonPath('data.bids.0.total', '51355.00')
            ->assertJsonPath('data.bids.0.lines.'.self::ITEM.'.amount', '1255.00')
            ->assertJsonPath('data.bids.0.flagCount', 2);
        self::assertEqualsCanonicalizing(
            [[self::ITEM, 'amount-differs', '9999'], [self::ITEM_TWO, 'quantity-changed', '3']],
            array_map(static fn (array $flag): array => [$flag['lineId'], $flag['kind'], $flag['value']], $response->json('data.bids.0.flags')),
        );

        // A financial offer that is not a priced copy of the sheet gets no total.
        self::assertNull(BoqPricedWorkbook::read('%PDF-1.4 not a workbook', [self::ITEM]));
    }

    public function test_ai_price_review_after_opening_for_chair_procurement_and_ceo_only(): void
    {
        $fake = $this->fakeReviewModel(null);
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '40', self::RATE_ONLY => '30'], 'recordVersion' => 0])->assertOk();
        $envelope = $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-ai', 'recordVersion' => 1])->assertOk()->json('data.sealedFinancialEnvelopeId');
        $bidId = $this->submitBid($envelope, 'ai');
        [$chair, $member, $procurement] = $this->seedCommittee();
        $ceo = $this->seedOwnerUser('owner-ceo', 'tender.award.approve');
        $review = '/api/v1/tenders/'.self::TENDER.'/opening-session/price-review';

        // Before opening nothing is sent to the AI and the review does not exist.
        Passport::actingAs($chair);
        $this->getJson($review)->assertNotFound()->assertJsonPath('error.code', 'PRICE_REVIEW_NOT_FOUND');
        $this->postJson($review, ['locale' => 'en'])->assertNotFound();
        self::assertSame([], $fake->calls);

        $this->openSession($bidId, $envelope);
        $fake->output = [
            'overview' => 'One bid was opened. Its total is 51355.00 EGP. Another total of 99999.00 was invented.',
            'findings' => [
                ['kind' => 'risk', 'key' => 'L3', 'bidId' => null, 'note' => 'Most of the total sits in the provisional sum.'],
                ['kind' => 'check', 'key' => 'L4', 'bidId' => $bidId, 'note' => 'Rate looks low for extra excavation.'],
                ['kind' => 'difference', 'key' => 'L2', 'bidId' => $bidId, 'note' => 'Differs by 77777 EGP.'],
                ['kind' => 'risk', 'key' => '', 'bidId' => null, 'note' => 'The bid must be awarded now.'],
                ['kind' => 'check', 'key' => 'L99', 'bidId' => (string) Str::uuid(), 'note' => 'Unknown line and bid.'],
            ],
            'pick' => ['bidId' => $bidId, 'reasons' => ['Only priced bid, total 51355.00.'], 'checkFirst' => 'Confirm the rate of line 4.'],
        ];
        $first = $this->postJson($review, ['locale' => 'en'])->assertCreated()
            ->assertJsonPath('data.review.version', 1)
            ->assertJsonPath('data.review.content.format', 2)
            ->assertJsonPath('data.review.content.pick.bidId', $bidId)
            ->assertJsonPath('data.review.content.pick.company', 'Synthetic Contractor')
            ->assertJsonPath('data.review.content.pick.checkFirst', 'Confirm the rate of line 4.')
            ->assertJsonPath('data.pickedBidId', $bidId)
            // "check" first; invented figures, award words, unknown lines and bids are cleaned.
            ->assertJsonPath('data.review.content.findings.0.kind', 'check')
            ->assertJsonPath('data.review.content.findings.0.ref', '4')
            ->assertJsonPath('data.review.content.findings.0.line', 'Extra excavation')
            ->assertJsonPath('data.review.content.findings.0.company', 'Synthetic Contractor')
            ->assertJsonPath('data.review.content.findings.0.rate', '30')
            ->assertJsonPath('data.review.content.findings.0.others', [])
            ->assertJsonPath('data.review.content.findings.1.ref', '')
            ->assertJsonPath('data.review.content.findings.1.bidId', null)
            ->assertJsonPath('data.review.content.findings.2.kind', 'risk')
            ->assertJsonPath('data.review.content.findings.2.ref', '3')
            ->assertJsonCount(3, 'data.review.content.findings')
            ->assertJsonPath('data.review.content.totals.0.company', 'Synthetic Contractor')
            ->assertJsonPath('data.review.content.linesReviewed', 4);
        self::assertStringNotContainsString('99999', (string) $first->json('data.review.content.overview'));
        self::assertStringContainsString('51355.00', (string) $first->json('data.review.content.overview'));
        $sent = (string) $fake->calls[0][1][0]['content'];
        self::assertStringContainsString('"rate":"125.5"', $sent);
        self::assertStringContainsString('"totalIfEmptyLinesPriced":"51355.00"', $sent);
        self::assertStringNotContainsString('technical', $sent);
        $this->assertDatabaseHas('site_assistant_uses', ['purpose' => 'bid-price-review', 'contract_id' => null]);
        $this->assertDatabaseHas('tender_package_audits', ['action' => 'tender.ai-price-review.write', 'tender_package_id' => self::TENDER]);
        self::assertStringNotContainsString('51355', (string) DB::table('tender_bid_price_reviews')->value('content_encrypted'));

        // An unknown bid in the pick is dropped; "Write again" keeps the older version.
        $fake->output['pick'] = ['bidId' => (string) Str::uuid(), 'reasons' => ['x']];
        Passport::actingAs($ceo);
        $this->getJson('/api/v1/tenders/'.self::TENDER.'/opening-session/boq-comparison')->assertOk()->assertJsonPath('data.viewer.lineByLine', true);
        $this->postJson($review, ['locale' => 'ar'])->assertCreated()
            ->assertJsonPath('data.review.version', 2)
            ->assertJsonPath('data.review.content.pick', null)
            ->assertJsonPath('data.pickedBidId', null)
            ->assertJsonCount(2, 'data.versions');
        Passport::actingAs($procurement);
        $this->getJson($review.'?version=1')->assertOk()->assertJsonPath('data.review.content.pick.bidId', $bidId);

        // A company may let its committee members use it (Role access switch).
        DB::table('companies')->where('id', self::OWNER)->update(['committee_members_ai_review' => true]);
        Passport::actingAs($member);
        $this->getJson($review)->assertOk();
        DB::table('companies')->where('id', self::OWNER)->update(['committee_members_ai_review' => false]);

        // Otherwise a committee member who is not the chair, and the bidder, never see it.
        Passport::actingAs($member);
        $this->getJson($review)->assertNotFound();
        $this->postJson($review, ['locale' => 'en'])->assertNotFound();
        Passport::actingAs($this->bidder);
        $this->getJson($review)->assertNotFound();
        self::assertCount(2, $fake->calls);

        // Garbled letters (UTF-8 read as Latin-1) are asked for once more, then refused; nothing is saved.
        Passport::actingAs($chair);
        $fake->output = ['overview' => 'Ø´Ø±ÙØ© Qantara Ø§ÙØ£ÙÙ', 'findings' => [], 'pick' => null];
        $this->postJson($review, ['locale' => 'ar'])->assertStatus(503)->assertJsonPath('error.code', 'ASSISTANT_UNAVAILABLE');
        self::assertCount(4, $fake->calls);
        self::assertSame(2, DB::table('tender_bid_price_reviews')->count());
        self::assertFalse(ReviewOpenedBidPrices::garbled(['overview' => 'شركة Qantara الأقل سعرًا، وCafé Société أعلى.']));
    }

    public function test_ai_price_review_counts_toward_the_monthly_allowance(): void
    {
        $this->fakeReviewModel(['overview' => 'A bid.', 'findings' => [], 'pick' => null]);
        config(['services.site_assistant.monthly_drafts_per_company' => 1]);
        $this->putJson(self::PATH, ['rates' => [self::ITEM => '125.5', self::ITEM_TWO => '40', self::RATE_ONLY => '30'], 'recordVersion' => 0])->assertOk();
        $envelope = $this->postJson(self::PATH.'/commands:seal', ['commandId' => 'boq-seal-cap', 'recordVersion' => 1])->assertOk()->json('data.sealedFinancialEnvelopeId');
        $bidId = $this->submitBid($envelope, 'cap');
        [$chair] = $this->seedCommittee();
        $this->openSession($bidId, $envelope);
        $review = '/api/v1/tenders/'.self::TENDER.'/opening-session/price-review';

        Passport::actingAs($chair);
        $this->getJson($review)->assertOk()->assertJsonPath('data.available', true)->assertJsonPath('data.review', null);
        $this->postJson($review, ['locale' => 'en'])->assertCreated()->assertJsonPath('data.remainingThisMonth', 0);
        $this->postJson($review, ['locale' => 'en'])->assertStatus(429)->assertJsonPath('error.code', 'ASSISTANT_LIMIT_REACHED');
        $this->postJson($review, ['locale' => 'fr'])->assertStatus(422);
    }

    private function seedOwnerUser(string $role, string $permission): User
    {
        $user = User::factory()->create();
        $account = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $account, 'company_id' => self::OWNER, 'label' => $role, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $account, 'company_id' => self::OWNER, 'role_id' => $role, 'permission_ids' => [$permission], 'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $account, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);

        return $user;
    }

    /** @param array<string,mixed>|null $output */
    private function fakeReviewModel(?array $output): object
    {
        $fake = new class($output) implements SiteAssistantModel
        {
            /** @var list<array{string,array<int,mixed>}> */
            public array $calls = [];

            /** @param array<string,mixed>|null $output */
            public function __construct(public ?array $output) {}

            public function isConfigured(): bool
            {
                return true;
            }

            public function modelName(): string
            {
                return 'fake-model';
            }

            public function complete(string $system, array $messages, array $schema): array
            {
                $this->calls[] = [$system, $messages];

                return ['outcome' => 'answered', 'output' => $this->output, 'inputTokens' => 900, 'outputTokens' => 150, 'cacheReadTokens' => 0];
            }
        };
        $this->app->instance(SiteAssistantModel::class, $fake);

        return $fake;
    }

    private function submitBid(string $envelope, string $key): string
    {
        $technical = $this->post('/api/v1/tenders/'.self::TENDER.'/bids/draft/evidence', [
            'envelope' => 'technical',
            'file' => UploadedFile::fake()->createWithContent('technical.pdf', 'private technical bid evidence '.$key),
        ], ['Idempotency-Key' => 'boq-technical-'.$key])->assertCreated()->json('data.file_version_id');

        return (string) $this->postJson('/api/v1/tenders/'.self::TENDER.'/commands:submit-sealed-bid', [
            'expected_concurrency_version' => 1, 'business_version' => 1, 'package_version' => 1,
            'technical_file_version_id' => $technical, 'financial_envelope_id' => $envelope,
        ], ['Idempotency-Key' => 'boq-submit-'.$key])->assertAccepted()->json('data.record_id');
    }

    /** @return list<User> chair, member, procurement manager */
    private function seedCommittee(): array
    {
        $users = [];
        $configuration = (string) Str::uuid();
        foreach ([['chair', 'owner-tender-committee-chair', 'tender.opening.attend'], ['member', 'owner-tender-committee-member', 'tender.opening.attend'], ['procurement', 'owner-procurement-manager', 'tender.opening.configure']] as [$key, $role, $permission]) {
            $user = User::factory()->create();
            $account = (string) Str::uuid();
            CustomerAccount::query()->create(['id' => $account, 'company_id' => self::OWNER, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account, 'user_id' => $user->id]);
            ScopedAccessGrant::query()->create(['id' => (string) Str::uuid(), 'customer_account_id' => $account, 'company_id' => self::OWNER, 'role_id' => $role, 'permission_ids' => [$permission], 'context' => [], 'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], 'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null, 'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $account, 'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null]);
            if ($key === 'chair') {
                DB::table('tender_opening_configurations')->insert([
                    'id' => $configuration, 'tender_package_id' => self::TENDER, 'business_version' => 1, 'command_id' => 'cfg-boq', 'command_fingerprint' => str_repeat('b', 64),
                    'chair_customer_account_id' => $account, 'required_attendance' => 1, 'opening_at' => now(), 'configured_by_customer_account_id' => $account, 'created_at' => now(),
                ]);
            }
            if ($key !== 'procurement') {
                DB::table('tender_opening_committee_members')->insert([
                    'id' => (string) Str::uuid(), 'opening_configuration_id' => $configuration, 'customer_account_id' => $account, 'role_reference' => $role, 'created_at' => now(),
                ]);
            }
            $users[] = $user;
        }

        return $users;
    }

    private function openSession(string $bidId, string $envelope): void
    {
        $session = (string) Str::uuid();
        DB::table('tender_opening_sessions')->insert([
            'id' => $session, 'tender_package_id' => self::TENDER, 'opening_configuration_id' => DB::table('tender_opening_configurations')->value('id'),
            'opened_by_customer_account_id' => DB::table('tender_opening_configurations')->value('chair_customer_account_id'), 'bid_count' => 1, 'opened_at' => now(), 'created_at' => now(),
        ]);
        DB::table('tender_opening_session_bids')->insert([
            'id' => (string) Str::uuid(), 'session_id' => $session, 'sealed_bid_id' => $bidId, 'company_id' => self::CONTRACTOR,
            'financial_envelope_id' => $envelope, 'content_sha256' => DB::table('tender_bid_draft_financial_envelopes')->where('id', $envelope)->value('content_sha256'),
            'server_received_at' => DB::table('tender_sealed_bids')->where('id', $bidId)->value('server_received_at'), 'created_at' => now(),
        ]);
    }

    private function seedSheet(): void
    {
        $sections = [
            ['id' => 'c1000000-0000-4000-8000-000000000001', 'title' => 'أعمال الخرسانة', 'lines' => [
                ['id' => self::ITEM, 'ref' => '1', 'description' => 'خرسانة عادية', 'unit' => 'م3', 'quantity' => '10', 'kind' => 'item', 'amount' => null],
                ['id' => self::ITEM_TWO, 'ref' => '2', 'description' => 'عزل', 'unit' => 'م2', 'quantity' => '2.5', 'kind' => 'item', 'amount' => null],
            ]],
            ['id' => 'c1000000-0000-4000-8000-000000000002', 'title' => 'Other', 'lines' => [
                ['id' => self::PROVISIONAL, 'ref' => '3', 'description' => 'Provisional sum', 'unit' => 'LS', 'quantity' => '1', 'kind' => 'provisional', 'amount' => '50000'],
                ['id' => self::RATE_ONLY, 'ref' => '4', 'description' => 'Extra excavation', 'unit' => 'm3', 'quantity' => null, 'kind' => 'rateOnly', 'amount' => null],
            ]],
        ];
        DB::table('tender_boq_sheets')->insert([
            'id' => (string) Str::uuid(), 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER, 'title' => 'مقايسة الأعمال',
            'currency' => 'EGP', 'sections' => json_encode($sections, JSON_THROW_ON_ERROR), 'record_version' => 1,
            'issued_file_version_id' => 'a4000000-0000-4000-8000-000000000001', 'issued_sections' => json_encode($sections, JSON_THROW_ON_ERROR),
            'issued_at' => now(), 'created_by_account_id' => self::OWNER_ACCOUNT, 'updated_by_account_id' => self::OWNER_ACCOUNT,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function seedTender(): void
    {
        DB::table('tender_work_fields')->insert(['id' => 'a1000000-0000-4000-8000-000000000009', 'code' => 'synthetic', 'label' => 'Synthetic', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('tender_packages')->insert(['id' => self::TENDER, 'project_id' => self::PROJECT, 'work_field_id' => 'a1000000-0000-4000-8000-000000000009', 'owner_company_id' => self::OWNER, 'package_number' => 'TND-SYN-001', 'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published', 'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::OWNER_ACCOUNT, 'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'seed-issued-docs', 'command_fingerprint' => hash('sha256', 'seed-issued-docs'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        $kinds = ['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'];
        DB::table('tender_prequalification_configurations')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'initial_deadline' => now()->addDay(), 'resubmission_deadline' => now()->addDays(2), 'clarification_deadline' => now()->addHours(12), 'bid_deadline' => now()->addDays(3), 'opening_at' => now()->addDays(4), 'bid_bond_required' => false, 'bid_bond_requirement_text' => null, 'required_evidence_kinds' => json_encode($kinds, JSON_THROW_ON_ERROR), 'required_evidence_formats' => json_encode(array_fill_keys($kinds, ['application/pdf']), JSON_THROW_ON_ERROR), 'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now()]);
        DB::table('tender_registrations')->insert(['id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::CONTRACTOR, 'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'state' => 'registered', 'business_version' => 1, 'record_version' => 1, 'command_id' => 'seed-registration', 'command_fingerprint' => hash('sha256', 'seed-registration'), 'created_at' => now(), 'updated_at' => now()]);
        $pinEvidence = [];
        $decisionEvidence = [];
        foreach ($kinds as $index => $kind) {
            $fileId = sprintf('a2000000-0000-4000-8000-%012d', $index + 1);
            $this->fileVersion($fileId, self::CONTRACTOR, $kind, self::PROJECT, self::REGISTRATION, self::TENDER);
            $ref = ['recordType' => 'controlled.file-version', 'recordId' => $fileId, 'businessVersion' => 1];
            $pinEvidence[] = ['fileVersionId' => $fileId, 'evidenceKind' => $kind, 'evidenceRef' => $ref];
            $decisionEvidence[] = ['fileVersionId' => $fileId, 'evidenceKind' => $kind, 'reference' => $ref];
        }
        DB::table('tender_prequalification_attempts')->insert(['id' => self::ATTEMPT, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION, 'company_id' => self::CONTRACTOR, 'attempt_number' => 1, 'status' => 'submitted', 'package_business_version' => 1, 'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'evidence_pins' => json_encode($pinEvidence, JSON_THROW_ON_ERROR), 'submitted_at' => now(), 'command_id' => 'seed-pass-attempt', 'command_fingerprint' => hash('sha256', 'seed-pass-attempt'), 'created_at' => now(), 'updated_at' => now()]);
        foreach ($pinEvidence as $pin) {
            DB::table('tender_prequalification_attempt_evidence')->insert(['id' => (string) Str::uuid(), 'attempt_id' => self::ATTEMPT, 'file_version_id' => $pin['fileVersionId'], 'evidence_kind' => $pin['evidenceKind'], 'evidence_ref' => json_encode($pin['evidenceRef'], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        }
        DB::table('tender_prequalification_decisions')->insert(['id' => 'a3000000-0000-4000-8000-000000000001', 'attempt_id' => self::ATTEMPT, 'criteria_id' => 'a3000000-0000-4000-8000-000000000002', 'criteria_version' => 1, 'decision' => 'Pass', 'score' => 100, 'evidence_refs' => json_encode($decisionEvidence, JSON_THROW_ON_ERROR), 'reason' => 'Synthetic pass for access test.', 'evaluator_customer_account_id' => self::OWNER_ACCOUNT, 'evaluated_at' => now(), 'command_id' => 'seed-pass-decision', 'command_fingerprint' => hash('sha256', 'seed-pass-decision'), 'created_at' => now(), 'updated_at' => now()]);
        foreach ([['boq', 'a4000000-0000-4000-8000-000000000001'], ['conditions', 'a4000000-0000-4000-8000-000000000002'], ['specifications', 'a4000000-0000-4000-8000-000000000003']] as [$kind, $id]) {
            $recordId = (string) Str::uuid();
            $this->fileVersion($id, self::OWNER, null, self::PROJECT, $recordId, null);
            $this->pin($kind, $id, ['recordType' => 'project-document', 'recordId' => $recordId, 'businessVersion' => 1]);
        }
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $drawingId = sprintf('a5000000-0000-4000-8000-%012d', $index + 1);
            $revisionId = sprintf('a6000000-0000-4000-8000-%012d', $index + 1);
            $fileId = sprintf('a7000000-0000-4000-8000-%012d', $index + 1);
            DB::table('design_drawings')->insert(['id' => $drawingId, 'project_id' => self::PROJECT, 'discipline' => $discipline, 'drawing_number' => 'D-'.$index, 'drawing_number_normalized' => 'D-'.$index, 'title' => 'Synthetic drawing', 'drawing_type' => 'plan', 'scale' => '1:100', 'status' => 'approved', 'command_id' => (string) Str::uuid(), 'command_fingerprint' => hash('sha256', $drawingId), 'registered_by_customer_account_id' => self::OWNER_ACCOUNT, 'record_version' => 1, 'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            DB::table('design_drawing_revisions')->insert(['id' => $revisionId, 'project_id' => self::PROJECT, 'drawing_id' => $drawingId, 'discipline' => $discipline, 'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => $fileId, 'evidence_ref' => json_encode(['fileVersionId' => $fileId], JSON_THROW_ON_ERROR), 'recorded_by_customer_account_id' => self::OWNER_ACCOUNT, 'uploader_company_id' => self::OWNER, 'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => (string) Str::uuid(), 'command_fingerprint' => hash('sha256', $revisionId), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
            $this->fileVersion($fileId, self::OWNER, null, self::PROJECT, $revisionId, null);
            $this->pin('drawings', $fileId, ['recordType' => 'design-drawing-revision', 'recordId' => $revisionId, 'businessVersion' => 1]);
            DB::table('tender_package_design_freezes')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'discipline' => $discipline, 'design_package_id' => sprintf('a8000000-0000-4000-8000-%012d', $index + 1), 'design_business_version' => 1, 'included_revisions' => json_encode([['drawingId' => $drawingId, 'revisionId' => $revisionId, 'businessVersion' => 1, 'fileVersionId' => $fileId]], JSON_THROW_ON_ERROR), 'created_at' => now()]);
        }
    }

    /** @param array{recordType:string,recordId:string,businessVersion:int} $source */
    private function pin(string $kind, string $fileId, array $source): void
    {
        DB::table('tender_package_file_versions')->insert(['id' => (string) Str::uuid(), 'tender_package_id' => self::TENDER, 'file_version_id' => $fileId, 'kind' => $kind, 'source_ref' => json_encode($source, JSON_THROW_ON_ERROR), 'created_at' => now()]);
    }

    private function fileVersion(string $id, string $company, ?string $kind, string $project, string $recordId, ?string $tender): void
    {
        DB::table('controlled_file_versions')->insert(['id' => 'file:'.$id, 'file_version_id' => $id, 'file_id' => (string) Str::uuid(), 'filename' => 'synthetic.pdf', 'media_type' => 'application/pdf', 'uploader_actor_id' => $company === self::OWNER ? self::OWNER_ACCOUNT : self::CONTRACTOR_ACCOUNT, 'uploader_company_id' => $company, 'server_recorded_at' => now(), 'object_version_id' => 'object:'.$id, 'checksum_sha256' => hash('sha256', $id), 'project_id' => $project, 'scope_company_id' => $tender === null && $company === self::OWNER ? null : $company, 'scope_contract_id' => null, 'scope_tender_id' => $tender, 'owning_record_type' => $kind === null ? 'design-drawing-revision' : 'tender.prequalification-evidence', 'owning_record_id' => $recordId, 'owning_business_version' => 1, 'lifecycle' => 'original', 'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null, 'evidence_kind' => $kind, 'expires_at' => now()->addYear()->toDateString(), 'created_at' => now()]);
    }
}
