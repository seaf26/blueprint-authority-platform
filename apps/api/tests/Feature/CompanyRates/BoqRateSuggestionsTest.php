<?php

namespace Tests\Feature\CompanyRates;

use App\Models\User;
use App\Modules\CompanyRates\Assistant\SuggestBoqRateItems;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\Site\Services\Assistant\SiteAssistantModel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 355: AI suggestions of rate-library items for BOQ lines. Wording and units only; nothing saved. */
final class BoqRateSuggestionsTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY_ID = '5a000000-0000-0000-0000-000000000001';

    private const OTHER_COMPANY_ID = '5a000000-0000-0000-0000-000000000002';

    private const ESTIMATOR_ACCOUNT_ID = '6a000000-0000-0000-0000-000000000001';

    private const VIEWER_ACCOUNT_ID = '6a000000-0000-0000-0000-000000000002';

    private const OTHER_ACCOUNT_ID = '6a000000-0000-0000-0000-000000000003';

    private const BUILDUP_ID = '7a000000-0000-0000-0000-000000000001';

    private const BLOCKWORK_ID = '7b000000-0000-0000-0000-000000000001';

    private const PLASTER_ID = '7b000000-0000-0000-0000-000000000002';

    private User $estimator;

    private User $viewer;

    private User $outsider;

    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
        config(['services.site_assistant.monthly_drafts_per_company' => 300]);
        Company::query()->create(['id' => self::COMPANY_ID, 'label' => 'Synthetic Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::OTHER_COMPANY_ID, 'label' => 'Other Contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        $this->estimator = $this->person(self::ESTIMATOR_ACCOUNT_ID, self::COMPANY_ID, 'contractor-estimator');
        $this->viewer = $this->person(self::VIEWER_ACCOUNT_ID, self::COMPANY_ID, 'contractor-site-engineer');
        $this->outsider = $this->person(self::OTHER_ACCOUNT_ID, self::OTHER_COMPANY_ID, 'contractor-estimator');
        foreach ([
            [self::BLOCKWORK_ID, 'BW-20', 'Blockwork 20 cm cement blocks, 1:3 mortar', 'm2', 'Architectural', 410.5],
            [self::PLASTER_ID, 'PL-01', 'Internal cement plaster 2 cm', 'm2', 'Architectural', 95.25],
        ] as [$id, $code, $description, $unit, $discipline, $cost]) {
            DB::table('company_rate_items')->insert([
                'id' => $id, 'company_id' => self::COMPANY_ID, 'code' => $code, 'description' => $description, 'unit' => $unit,
                'discipline' => $discipline, 'parts' => json_encode([['kind' => 'material', 'name' => 'Synthetic part', 'unit' => $unit, 'quantity' => 1, 'wastePct' => 0, 'unitCost' => $cost]]),
                'record_version' => 1, 'created_by_account_id' => self::ESTIMATOR_ACCOUNT_ID, 'updated_by_account_id' => self::ESTIMATOR_ACCOUNT_ID,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        }
        DB::table('company_price_buildups')->insert([
            'id' => self::BUILDUP_ID, 'company_id' => self::COMPANY_ID, 'title' => 'Villa B tender', 'reference' => null, 'currency' => 'EGP',
            'overhead_pct' => 10, 'profit_pct' => 8, 'lines' => json_encode([]), 'record_version' => 1,
            'created_by_account_id' => self::ESTIMATOR_ACCOUNT_ID, 'updated_by_account_id' => self::ESTIMATOR_ACCOUNT_ID, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_rate_suggestions_are_off_by_default_and_only_for_build_up_editors_of_the_same_company(): void
    {
        $fake = $this->fakeModel(false);
        $url = '/api/v1/company/price-buildups/'.self::BUILDUP_ID.'/rate-suggestions';
        $body = ['lines' => [['line' => 0, 'description' => 'Blockwork 20 cm', 'unit' => 'm2']]];

        Passport::actingAs($this->estimator);
        $this->getJson($url)->assertOk()->assertExactJson(['data' => ['available' => false, 'remainingThisMonth' => 0]]);
        $this->postJson($url, $body)->assertNotFound()->assertJsonPath('error.code', 'ASSISTANT_DISABLED');

        $fake = $this->fakeModel(true);
        $this->getJson($url)->assertOk()->assertJsonPath('data.available', true);
        $this->postJson($url, $body + ['quantity' => 5])->assertStatus(422);
        $this->postJson($url, ['lines' => [['line' => 0, 'description' => 'x', 'rate' => 5]]])->assertStatus(422);

        foreach ([$this->viewer, $this->outsider] as $person) {
            Passport::actingAs($person);
            $this->getJson($url)->assertNotFound()->assertJsonPath('error.code', 'RATE_SUGGESTIONS_NOT_FOUND');
            $this->postJson($url, $body)->assertNotFound();
        }
        $this->assertSame([], $fake->calls);
        $this->assertSame(0, DB::table('site_assistant_uses')->count());
    }

    public function test_suggestions_use_only_wording_and_units_and_drop_unknown_lines_and_codes(): void
    {
        $fake = $this->fakeModel(true, ['matches' => [
            ['line' => 3, 'code' => 'BW-20', 'reason' => 'Same 20 cm blockwork.'],
            ['line' => 4, 'code' => 'PL-01', 'reason' => 'Plaster, measured per metre run.'],
            ['line' => 7, 'code' => 'XX-99', 'reason' => 'Invented code.'],
            ['line' => 8, 'code' => '', 'reason' => 'No item for waterproofing membranes.'],
            ['line' => 42, 'code' => 'BW-20', 'reason' => 'A line that was not sent.'],
            ['line' => 3, 'code' => 'PL-01', 'reason' => 'A second answer for the same line.'],
        ]]);
        Passport::actingAs($this->estimator);

        $this->postJson('/api/v1/company/price-buildups/'.self::BUILDUP_ID.'/rate-suggestions', ['locale' => 'en', 'lines' => [
            ['line' => 3, 'ref' => 'A-01', 'description' => 'Blockwork 20 cm thick in cement blocks', 'unit' => 'م٢'],
            ['line' => 4, 'ref' => 'A-02', 'description' => 'Cement plaster to walls', 'unit' => 'm'],
            ['line' => 7, 'ref' => null, 'description' => 'Ceramic tiles 60x60', 'unit' => 'm2'],
            ['line' => 8, 'ref' => 'A-09', 'description' => 'Bituminous waterproofing membrane', 'unit' => 'sq.m'],
        ]])
            ->assertOk()
            ->assertJsonPath('data.suggestions', [
                ['line' => 3, 'rateItemId' => self::BLOCKWORK_ID, 'code' => 'BW-20', 'description' => 'Blockwork 20 cm cement blocks, 1:3 mortar', 'unit' => 'm2', 'unitDiffers' => false, 'reason' => 'Same 20 cm blockwork.'],
                ['line' => 4, 'rateItemId' => self::PLASTER_ID, 'code' => 'PL-01', 'description' => 'Internal cement plaster 2 cm', 'unit' => 'm2', 'unitDiffers' => true, 'reason' => 'Plaster, measured per metre run.'],
            ])
            ->assertJsonPath('data.noMatch', [['line' => 7, 'reason' => ''], ['line' => 8, 'reason' => 'No item for waterproofing membranes.']]);

        $this->assertCount(1, $fake->calls);
        [$system, $messages] = $fake->calls[0];
        $this->assertStringContainsString('give no match', $system);
        $sent = $messages[0]['content'];
        $this->assertStringContainsString('Blockwork 20 cm cement blocks', $sent);
        $this->assertStringContainsString('Bituminous waterproofing membrane', $sent);
        foreach (['410.5', '95.25', 'unitCost', 'quantity', 'overhead', 'profit'] as $private) {
            $this->assertStringNotContainsString($private, $sent);
        }
        $use = DB::table('site_assistant_uses')->sole();
        $this->assertSame('boq-match', $use->purpose);
        $this->assertNull($use->project_id);
        $this->assertNull($use->contract_id);
        $this->assertSame([], json_decode((string) DB::table('company_price_buildups')->where('id', self::BUILDUP_ID)->value('lines'), true));
    }

    public function test_unit_keys_treat_common_spellings_as_the_same_unit(): void
    {
        foreach (['m2' => ['m²', 'M2', 'sq.m', 'م٢', 'sqm'], 'm3' => ['m³', 'cu.m', 'م٣'], 'no' => ['No.', 'nr', 'each'], 'm' => ['l.m', 'rm', 'm']] as $key => $spellings) {
            foreach ($spellings as $spelling) {
                $this->assertSame($key, SuggestBoqRateItems::unitKey($spelling), $spelling);
            }
        }
        $this->assertNull(SuggestBoqRateItems::unitKey('  '));
    }

    private function person(string $accountId, string $companyId, string $role): User
    {
        $user = User::factory()->create();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => $companyId, 'label' => 'Synthetic '.$role, 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);
        ScopedAccessGrant::query()->create([
            'id' => '9c000000-0000-0000-0000-'.substr($accountId, -12),
            'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => ['tender.clarification.submit'], 'context' => [],
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'scope_kind' => 'company', 'scope_company_id' => $companyId, 'scope_project_id' => null, 'scope_tender_id' => null, 'scope_contract_id' => null,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addHour(), 'grantor_customer_account_id' => $accountId,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
        ]);

        return $user;
    }

    /** @param array<string,mixed>|null $output */
    private function fakeModel(bool $configured, ?array $output = null): object
    {
        $fake = new class($configured, $output) implements SiteAssistantModel
        {
            /** @var list<array{string,array<int,mixed>}> */
            public array $calls = [];

            /** @param array<string,mixed>|null $output */
            public function __construct(public bool $configured, public ?array $output) {}

            public function isConfigured(): bool
            {
                return $this->configured;
            }

            public function modelName(): string
            {
                return 'fake-model';
            }

            public function complete(string $system, array $messages, array $schema): array
            {
                $this->calls[] = [$system, $messages];

                return ['outcome' => 'answered', 'output' => $this->output ?? ['matches' => []], 'inputTokens' => 800, 'outputTokens' => 90, 'cacheReadTokens' => 0];
            }
        };
        $this->app->instance(SiteAssistantModel::class, $fake);

        return $fake;
    }
}
