<?php

namespace Tests\Feature\Purchasing;

use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;

/** Spec 364 part 1: the company's private supplier list and buying rules. */
final class SupplierBookTest extends PurchasingTestCase
{
    /** @param array<string,mixed> $extra */
    private function add(string $by, array $extra = []): TestResponse
    {
        return $this->as($by)->postJson('/api/v1/company/purchasing/suppliers', ['recordVersion' => 0, 'supplier' => $this->supplier($extra)]);
    }

    /**
     * @param  array<string,mixed>  $extra
     * @return array<string,mixed>
     */
    private function supplier(array $extra = []): array
    {
        return $extra + ['name' => 'Synthetic Steel', 'sells' => 'Steel bars', 'contactName' => 'Synthetic contact', 'phone' => '+20 100 000 0000', 'email' => 'steel@example.test',
            'paymentDays' => 30, 'taxRegistrationNumber' => '000-000-000', 'notes' => null, 'active' => true];
    }

    public function test_the_buyer_and_the_director_keep_the_list_and_site_people_never_see_it(): void
    {
        $id = $this->add('buyer')->assertOk()->assertJsonPath('data.suppliers.0.name', 'Synthetic Steel')->assertJsonPath('data.suppliers.0.paymentDays', 30)
            ->assertJsonPath('data.canSetRules', false)->json('data.suppliers.0.id');
        $this->add('director', ['name' => 'synthetic STEEL'])->assertConflict()->assertJsonPath('error.code', 'DUPLICATE_NAME');
        $this->add('director', ['name' => ' Synthetic   Steel '])->assertConflict()->assertJsonPath('error.code', 'DUPLICATE_NAME');
        $save = fn (int $version): TestResponse => $this->as('director')->putJson("/api/v1/company/purchasing/suppliers/{$id}", ['recordVersion' => $version, 'supplier' => $this->supplier(['active' => false])]);
        $save(1)->assertOk()->assertJsonPath('data.suppliers.0.active', false)->assertJsonPath('data.suppliers.0.recordVersion', 2);
        $save(1)->assertConflict()->assertJsonPath('error.code', 'VERSION_CONFLICT');
        $event = DB::table('purchasing_events')->where('subject_type', 'supplier')->where('sequence', 2)->value('details');
        $this->assertSame(['fields' => ['is_active']], json_decode((string) $event, true));
        foreach (['siteManager', 'siteEngineer', 'owner', 'residentEngineer', 'colleague'] as $other) {
            $this->as($other)->getJson('/api/v1/company/purchasing')->assertNotFound();
            $this->add($other)->assertNotFound();
        }
    }

    public function test_bad_supplier_values_are_refused(): void
    {
        foreach ([['name' => ''], ['email' => 'not-an-email'], ['paymentDays' => 366], ['paymentDays' => '30'], ['active' => 1], ['price' => 1], ['phone' => str_repeat('1', 41)]] as $case) {
            $this->add('buyer', $case)->assertUnprocessable();
        }
        $this->assertDatabaseCount('purchasing_suppliers', 0);
    }

    public function test_only_the_director_sets_the_rules_and_until_then_the_director_approves_everything(): void
    {
        $rules = fn (string $by, ?int $limit, int $ask, int $version): TestResponse => $this->as($by)
            ->putJson('/api/v1/company/purchasing/rules', ['recordVersion' => $version, 'rules' => ['buyerLimitMinor' => $limit, 'suppliersToAsk' => $ask, 'vatMaterialsPercent' => null, 'vatDeliveryPercent' => null]]);
        $this->as('buyer')->getJson('/api/v1/company/purchasing')->assertOk()->assertJsonPath('data.rules.buyerLimitMinor', null)
            ->assertJsonPath('data.rules.suppliersToAsk', 3)->assertJsonPath('data.contracts.0.contractId', self::CONTRACT);
        $rules('buyer', 10_000_000, 3, 0)->assertForbidden();
        $rules('director', 10_000_000, 2, 0)->assertOk()->assertJsonPath('data.rules.buyerLimitMinor', 10_000_000)->assertJsonPath('data.rules.recordVersion', 1);
        $rules('director', 5, 2, 0)->assertConflict();
        $rules('director', -1, 2, 1)->assertUnprocessable();
        $rules('director', 5, 0, 1)->assertUnprocessable();
        $rules('director', null, 3, 1)->assertOk()->assertJsonPath('data.rules.buyerLimitMinor', null);
        $this->assertDatabaseCount('purchasing_events', 2);
    }
}
