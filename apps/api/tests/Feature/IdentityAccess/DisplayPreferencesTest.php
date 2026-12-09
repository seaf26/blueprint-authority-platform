<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Owner decision 2026-12-08: each person's dashboard look is saved to their own account. */
final class DisplayPreferencesTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY = '58000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();
        Company::query()->create(['id' => self::COMPANY, 'label' => 'Nile', 'company_types' => ['Owner'], 'status' => 'active', 'record_version' => 1]);
    }

    public function test_starts_empty_then_saves_and_merges_own_choices(): void
    {
        Passport::actingAs($this->person('ada'));

        $this->getJson('/api/v1/me/display-preferences')->assertOk()->assertHeader('Cache-Control', 'no-store, private')
            ->assertJsonPath('data.saved', false)->assertJsonPath('data.record_version', 0);

        $this->putJson('/api/v1/me/display-preferences', ['preferences' => ['theme_preset' => 'ocean', 'sidebar_tone' => 'bold']])
            ->assertOk()->assertJsonPath('data.saved', true)->assertJsonPath('data.record_version', 1)
            ->assertJsonPath('data.preferences.theme_preset', 'ocean');

        $this->putJson('/api/v1/me/display-preferences', ['preferences' => ['corner_style' => 'round']])
            ->assertOk()->assertJsonPath('data.record_version', 2)
            ->assertJsonPath('data.preferences.theme_preset', 'ocean')
            ->assertJsonPath('data.preferences.sidebar_tone', 'bold')
            ->assertJsonPath('data.preferences.corner_style', 'round');

        $this->getJson('/api/v1/me/display-preferences')->assertOk()->assertJsonPath('data.preferences.corner_style', 'round');
    }

    public function test_each_person_sees_only_their_own(): void
    {
        Passport::actingAs($this->person('ada'));
        $this->putJson('/api/v1/me/display-preferences', ['preferences' => ['theme_preset' => 'rose']])->assertOk();

        Passport::actingAs($this->person('bo'));
        $this->getJson('/api/v1/me/display-preferences')->assertOk()->assertJsonPath('data.saved', false);
    }

    public function test_refuses_unknown_keys_and_bad_values(): void
    {
        Passport::actingAs($this->person('ada'));

        foreach ([
            ['preferences' => ['colour' => 'red']],
            ['preferences' => ['theme_preset' => '<script>']],
            ['preferences' => ['theme_preset' => 5]],
            ['preferences' => []],
            ['preferences' => ['ocean']],
            ['preferences' => ['theme_preset' => 'ocean'], 'extra' => true],
            [],
        ] as $body) {
            $this->putJson('/api/v1/me/display-preferences', $body)->assertStatus(422);
        }
        $this->getJson('/api/v1/me/display-preferences')->assertOk()->assertJsonPath('data.saved', false);
    }

    public function test_requires_sign_in(): void
    {
        $this->getJson('/api/v1/me/display-preferences')->assertUnauthorized();
        $this->putJson('/api/v1/me/display-preferences', ['preferences' => ['theme_preset' => 'ocean']])->assertUnauthorized();
    }

    private function person(string $key): User
    {
        $user = User::factory()->create(['email' => $key.'@look.example.test']);
        $accountId = (string) Str::uuid();
        CustomerAccount::query()->create(['id' => $accountId, 'company_id' => self::COMPANY, 'label' => ucfirst($key), 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $accountId, 'user_id' => $user->id]);

        return $user;
    }
}
