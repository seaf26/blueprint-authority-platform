<?php

namespace Tests\Feature\Purchasing;

use Illuminate\Support\Facades\DB;

/** Owner decision 23 Dec 2026: a contractor's site people and document controllers read the library, never its costs. */
final class LibraryCostsTest extends PurchasingTestCase
{
    private const BUILDUP = 'e7000000-0000-4000-8000-000000000061';

    protected function setUp(): void
    {
        parent::setUp();
        DB::table('company_price_buildups')->insert([
            'id' => self::BUILDUP, 'company_id' => self::CONTRACTOR_COMPANY, 'title' => 'Synthetic bid', 'reference' => null, 'currency' => 'EGP',
            'overhead_pct' => 10, 'profit_pct' => 5, 'lines' => '[]', 'created_by_account_id' => self::PEOPLE['director'][0],
            'updated_by_account_id' => self::PEOPLE['director'][0], 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    public function test_site_people_and_document_controllers_read_the_items_without_any_cost(): void
    {
        foreach (['siteManager', 'siteEngineer', 'documentController'] as $person) {
            $response = $this->as($person)->getJson('/api/v1/company/rate-items')->assertOk()
                ->assertJsonPath('data.canSeeCosts', false)->assertJsonPath('data.canEdit', false)
                ->assertJsonPath('data.items.0.code', 'ST-01')->assertJsonPath('data.items.0.unit', 'ton')
                ->assertJsonPath('data.items.0.cost', null)->assertJsonPath('data.items.0.parts', []);
            foreach (['42000', '44100', '45654', '777', 'unitCost'] as $secret) {
                $this->assertStringNotContainsString($secret, (string) $response->getContent());
            }
        }
    }

    public function test_price_build_ups_are_closed_to_them(): void
    {
        foreach (['siteManager', 'siteEngineer', 'documentController'] as $person) {
            $this->as($person)->getJson('/api/v1/company/price-buildups')->assertForbidden()->assertJsonPath('error.code', 'COSTS_HIDDEN');
            $this->getJson('/api/v1/company/price-buildups/'.self::BUILDUP)->assertForbidden()->assertJsonPath('error.code', 'COSTS_HIDDEN');
            $this->getJson('/api/v1/company/price-buildups/'.self::BUILDUP.'/rate-suggestions')->assertNotFound();
        }
    }

    public function test_office_people_and_people_with_two_jobs_still_see_the_costs(): void
    {
        foreach (['director', 'buyer', 'engineerDirector', 'colleague'] as $person) {
            $this->as($person)->getJson('/api/v1/company/rate-items')->assertOk()
                ->assertJsonPath('data.canSeeCosts', true)->assertJsonPath('data.items.0.cost.total', 45654)
                ->assertJsonPath('data.items.0.parts.0.unitCost', 42000);
            $this->getJson('/api/v1/company/price-buildups')->assertOk()->assertJsonPath('data.buildups.0.id', self::BUILDUP);
            $this->getJson('/api/v1/company/price-buildups/'.self::BUILDUP)->assertOk()->assertJsonPath('data.items.0.cost.total', 45654);
        }
    }

    public function test_the_costs_stay_hidden_after_the_job_ends(): void
    {
        foreach (['siteEngineer', 'documentController'] as $person) {
            DB::table('scoped_access_grants')->where('customer_account_id', self::PEOPLE[$person][0])
                ->update(['status' => 'revoked', 'revoked_at' => now()]);
            $this->as($person)->getJson('/api/v1/company/rate-items')->assertOk()->assertJsonPath('data.canSeeCosts', false);
            $this->getJson('/api/v1/company/price-buildups')->assertForbidden();
        }
    }

    public function test_a_directors_ended_job_does_not_keep_the_costs_open_for_a_site_engineer(): void
    {
        DB::table('scoped_access_grants')->where('customer_account_id', self::PEOPLE['engineerDirector'][0])
            ->where('role_id', 'contractor-director')->update(['effective_until' => now()->subMinute()]);
        $this->as('engineerDirector')->getJson('/api/v1/company/rate-items')->assertOk()->assertJsonPath('data.canSeeCosts', false);
    }
}
