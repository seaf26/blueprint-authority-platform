<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Mail\TwoStepCodeMail;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Services\ClientAddress;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Mail;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Passport;
use Tests\TestCase;

/** Spec 349 phase 1: the emailed second sign-in step and its enforcement in the password grant. */
class TwoStepSignInTest extends TestCase
{
    use RefreshDatabase;

    private const COMPANY = '92000000-0000-0000-0000-000000000001';

    private const ACCOUNT = '93000000-0000-0000-0000-000000000001';

    private string $keys;

    private object $client;

    protected function setUp(): void
    {
        parent::setUp();
        $this->keys = sys_get_temp_dir().'/passport-test-'.bin2hex(random_bytes(16));
        mkdir($this->keys, 0700, true);
        Passport::loadKeysFrom($this->keys);
        Artisan::call('passport:keys');
        $this->client = app(ClientRepository::class)->createPasswordGrantClient('Two-step test client', 'users', true);
        Mail::fake();
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->keys);
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_a_person_who_does_not_need_two_step_signs_in_as_before(): void
    {
        $this->person();

        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', false);
        Mail::assertNothingQueued();
        Mail::assertNothingSent();
        $this->grant('p@example.test', 'correct-password-1')->assertOk()->assertJsonStructure(['access_token']);
    }

    public function test_wrong_password_and_unknown_email_look_the_same_and_send_nothing(): void
    {
        $this->person(['two_step_enabled' => true]);

        $wrong = $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'nope'])->assertStatus(401);
        $unknown = $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'nobody@example.test', 'password' => 'nope'])->assertStatus(401);
        $this->assertSame($wrong->json('error.code'), $unknown->json('error.code'));
        Mail::assertNothingQueued();
        Mail::assertNothingSent();
    }

    public function test_the_code_finishes_the_sign_in_once_and_the_grant_refuses_without_it(): void
    {
        $this->person(['two_step_enabled' => true]);

        // Knowing the password is not enough, even straight to the API.
        $this->grant('p@example.test', 'correct-password-1')->assertStatus(400);

        [$challenge, $code] = $this->start();
        $this->assertDatabaseMissing('two_step_challenges', ['code_hash' => $code]);
        $this->grant('p@example.test', 'correct-password-1')->assertStatus(400);

        $wrong = $code === '000000' ? '000001' : '000000';
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $wrong])
            ->assertStatus(422)->assertJsonPath('error.code', 'TWO_STEP_CODE_INVALID');
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $code])
            ->assertOk()->assertJsonPath('data.verified', true);
        // A challenge is used for one verification.
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $code])->assertStatus(422);

        $this->grant('p@example.test', 'correct-password-1')->assertOk()->assertJsonStructure(['access_token', 'refresh_token']);
        $this->grant('p@example.test', 'correct-password-1')->assertStatus(400);
    }

    public function test_five_wrong_tries_kill_the_code_and_it_expires(): void
    {
        $this->person(['two_step_enabled' => true]);
        [$challenge, $code] = $this->start();
        $wrong = $code === '000000' ? '000001' : '000000';
        for ($i = 0; $i < 5; $i++) {
            $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $wrong])->assertStatus(422);
        }
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $code])->assertStatus(422);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'two-step.locked']);

        Carbon::setTestNow(now()->addMinutes(2));
        [$second, $secondCode] = $this->start();
        Carbon::setTestNow(now()->addMinutes(11));
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $second, 'code' => $secondCode])->assertStatus(422);
    }

    public function test_a_verified_sign_in_must_follow_within_two_minutes(): void
    {
        $this->person(['two_step_enabled' => true]);
        [$challenge, $code] = $this->start();
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $challenge, 'code' => $code])->assertOk();
        Carbon::setTestNow(now()->addSeconds(130));
        $this->grant('p@example.test', 'correct-password-1')->assertStatus(400);
    }

    public function test_new_codes_are_spaced_and_limited_and_the_newest_replaces_the_older(): void
    {
        $this->person(['two_step_enabled' => true]);
        [$first, $firstCode] = $this->start();
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertStatus(429)->assertHeader('Retry-After', '60')->assertJsonPath('error.code', 'TWO_STEP_RATE_LIMITED');

        Carbon::setTestNow(now()->addSeconds(61));
        [$second, $secondCode] = $this->start();
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $first, 'code' => $firstCode])->assertStatus(422);
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => $second, 'code' => $secondCode])->assertOk();

        for ($i = 0; $i < 3; $i++) {
            Carbon::setTestNow(now()->addSeconds(61));
            $this->start();
        }
        Carbon::setTestNow(now()->addSeconds(61));
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertStatus(429)->assertHeader('Retry-After', '3600');
    }

    public function test_a_company_requirement_and_the_platform_company_apply_without_a_personal_opt_in(): void
    {
        $this->person([], ['two_step_required' => true]);
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', true);
        $this->grant('p@example.test', 'correct-password-1')->assertStatus(400);

        DB::table('companies')->where('id', self::COMPANY)->update(['two_step_required' => false]);
        Carbon::setTestNow(now()->addMinutes(2));
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', false);

        DB::table('companies')->where('id', self::COMPANY)->update(['company_types' => json_encode(['Platform'])]);
        config(['identity_access.two_step.platform_admins_required' => true]);
        Carbon::setTestNow(now()->addMinutes(2));
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', true);

        // The only way to relax the Platform rule is the setting, which production leaves on.
        config(['identity_access.two_step.platform_admins_required' => false]);
        Carbon::setTestNow(now()->addMinutes(2));
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', false);
    }

    /** Owner decision 16 Dec 2026: with the main switch off, every account signs in with its password and no email is sent. */
    public function test_with_two_step_switched_off_everyone_signs_in_with_the_password_alone(): void
    {
        Mail::fake();
        config(['identity_access.two_step.enabled' => false, 'identity_access.two_step.platform_admins_required' => true]);
        $this->person(['two_step_enabled' => true], ['two_step_required' => true, 'company_types' => ['Platform']]);

        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', false);
        $this->grant('p@example.test', 'correct-password-1')->assertOk();
        Mail::assertNothingSent();
        Mail::assertNothingQueued();
        self::assertSame(0, DB::table('two_step_challenges')->count());
    }

    public function test_sign_in_limits_follow_the_visitor_address_only_when_the_web_app_proves_itself(): void
    {
        config(['identity_access.bff.shared_secret' => 'bff-secret-for-test']);
        $mine = ['X-Identity-Bff-Secret' => 'bff-secret-for-test', 'X-Client-Address' => '203.0.113.7'];
        // Eight tries on one account from one visitor, then the ninth is stopped.
        for ($i = 0; $i < 8; $i++) {
            $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'victim@example.test', 'password' => 'guess-'.$i], $mine)->assertStatus(401);
        }
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'victim@example.test', 'password' => 'guess-9'], $mine)->assertStatus(429);

        // A different account is not affected by that crowd's attempts, and a different visitor is judged on their own.
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'other@example.test', 'password' => 'x'], $mine)->assertStatus(401);
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'victim@example.test', 'password' => 'x'], ['X-Identity-Bff-Secret' => 'bff-secret-for-test', 'X-Client-Address' => '203.0.113.99'])->assertStatus(429);
    }

    public function test_a_claimed_visitor_address_without_the_secret_is_ignored(): void
    {
        config(['identity_access.bff.shared_secret' => 'bff-secret-for-test']);
        $request = Request::create('/x', 'POST', server: ['REMOTE_ADDR' => '198.51.100.5']);
        $request->headers->set('X-Client-Address', '203.0.113.7');
        $this->assertSame('198.51.100.5', ClientAddress::of($request));
        $request->headers->set('X-Identity-Bff-Secret', 'wrong');
        $this->assertSame('198.51.100.5', ClientAddress::of($request));
        $request->headers->set('X-Identity-Bff-Secret', 'bff-secret-for-test');
        $this->assertSame('203.0.113.7', ClientAddress::of($request));
        $request->headers->set('X-Client-Address', 'not-an-ip');
        $this->assertSame('198.51.100.5', ClientAddress::of($request));
    }

    public function test_bad_input_is_refused_without_detail(): void
    {
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test'])->assertStatus(422);
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => 'not-a-uuid', 'code' => '123456'])->assertStatus(422);
        $this->postJson('/api/v1/auth/sign-in/verify', ['challengeId' => '94000000-0000-0000-0000-000000000001', 'code' => '12345'])->assertStatus(422);
    }

    public function test_a_person_turns_two_step_on_freely_and_off_only_with_an_emailed_code(): void
    {
        $user = $this->person();
        Passport::actingAs($user);

        $this->getJson('/api/v1/me/two-step')->assertOk()->assertJsonPath('data.enabled', false)->assertJsonPath('data.canManageCompany', false);
        $this->putJson('/api/v1/me/two-step', ['enabled' => true])->assertOk()->assertJsonPath('data.enabled', true);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'two-step.enabled']);

        $this->putJson('/api/v1/me/two-step', ['enabled' => false])->assertStatus(422)->assertJsonPath('error.code', 'TWO_STEP_CODE_NEEDED');
        $this->assertTrue((bool) $user->refresh()->two_step_enabled);

        Mail::fake();
        $challenge = $this->postJson('/api/v1/me/two-step/code')->assertOk()->json('data.challengeId');
        $code = null;
        Mail::assertQueued(TwoStepCodeMail::class, function (TwoStepCodeMail $mail) use (&$code): bool {
            $code = $mail->code;

            return true;
        });
        $wrong = $code === '000000' ? '000001' : '000000';
        $this->putJson('/api/v1/me/two-step', ['enabled' => false, 'challengeId' => $challenge, 'code' => $wrong])
            ->assertStatus(422)->assertJsonPath('error.code', 'TWO_STEP_CODE_INVALID');
        $this->putJson('/api/v1/me/two-step', ['enabled' => false, 'challengeId' => $challenge, 'code' => $code])
            ->assertOk()->assertJsonPath('data.enabled', false);
        $this->assertFalse((bool) $user->refresh()->two_step_enabled);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'two-step.disabled']);
        // The used code cannot switch it off again, and nobody else's code works.
        $this->putJson('/api/v1/me/two-step', ['enabled' => true])->assertOk();
        $this->putJson('/api/v1/me/two-step', ['enabled' => false, 'challengeId' => $challenge, 'code' => $code])->assertStatus(422);
    }

    public function test_someone_elses_code_cannot_turn_my_two_step_off(): void
    {
        $user = $this->person(['two_step_enabled' => true]);
        $other = User::factory()->create(['email' => 'q@example.test', 'password' => 'correct-password-1', 'two_step_enabled' => true]);
        Passport::actingAs($other);
        Mail::fake();
        $challenge = $this->postJson('/api/v1/me/two-step/code')->assertOk()->json('data.challengeId');
        $code = null;
        Mail::assertQueued(TwoStepCodeMail::class, function (TwoStepCodeMail $mail) use (&$code): bool {
            $code = $mail->code;

            return true;
        });
        Passport::actingAs($user);
        $this->putJson('/api/v1/me/two-step', ['enabled' => false, 'challengeId' => $challenge, 'code' => $code])->assertStatus(422);
        $this->assertTrue((bool) $user->refresh()->two_step_enabled);
    }

    public function test_only_the_billing_administrator_can_require_two_step_for_the_company(): void
    {
        $user = $this->person();
        Passport::actingAs($user);
        $this->putJson('/api/v1/company/two-step', ['required' => true])->assertStatus(403);
        $this->assertDatabaseHas('companies', ['id' => self::COMPANY, 'two_step_required' => false]);

        CustomerAccount::query()->where('id', self::ACCOUNT)->update(['company_capabilities' => ['COMPANY_BILLING_ADMINISTRATOR']]);
        $this->getJson('/api/v1/me/two-step')->assertJsonPath('data.canManageCompany', true);
        $this->putJson('/api/v1/company/two-step', ['required' => 'yes'])->assertStatus(422);
        $this->putJson('/api/v1/company/two-step', ['required' => true])->assertOk()->assertJsonPath('data.companyRequired', true);
        $this->assertDatabaseHas('companies', ['id' => self::COMPANY, 'two_step_required' => true]);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'two-step.company-required']);
        // It now applies to every member at their next sign-in.
        $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', true);
        $this->putJson('/api/v1/company/two-step', ['required' => false])->assertOk()->assertJsonPath('data.companyRequired', false);
    }

    /** @return array{0: string, 1: string} challenge id and the emailed code */
    private function start(): array
    {
        Mail::fake();
        $response = $this->postJson('/api/v1/auth/sign-in/start', ['email' => 'p@example.test', 'password' => 'correct-password-1'])
            ->assertOk()->assertJsonPath('data.twoStep', true)->assertJsonPath('data.expiresInSeconds', 600);
        $code = null;
        Mail::assertQueued(TwoStepCodeMail::class, function (TwoStepCodeMail $mail) use (&$code): bool {
            $code = $mail->code;

            return true;
        });
        $this->assertMatchesRegularExpression('/^\d{6}$/', (string) $code);

        return [$response->json('data.challengeId'), (string) $code];
    }

    private function grant(string $email, string $password)
    {
        return $this->postJson('/oauth/token', [
            'grant_type' => 'password',
            'client_id' => $this->client->id,
            'client_secret' => $this->client->plainSecret,
            'username' => $email,
            'password' => $password,
        ]);
    }

    /**
     * @param  array<string, mixed>  $user
     * @param  array<string, mixed>  $company
     */
    private function person(array $user = [], array $company = []): User
    {
        $person = User::factory()->create($user + ['email' => 'p@example.test', 'password' => 'correct-password-1']);
        Company::query()->create($company + ['id' => self::COMPANY, 'label' => 'Synthetic Company', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::COMPANY, 'label' => 'Synthetic', 'status' => 'active', 'record_version' => 1]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => self::ACCOUNT, 'user_id' => $person->id]);

        return $person;
    }
}
