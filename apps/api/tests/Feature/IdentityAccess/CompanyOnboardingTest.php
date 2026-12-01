<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Mail\CompanyInvitationMail;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use Tests\TestCase;

final class CompanyOnboardingTest extends TestCase
{
    use RefreshDatabase;

    private const STRONG_PASSWORD = 'Correct-horse-battery-9';

    private User $platformUser;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->flushOnboardingThrottle();
        $this->platformUser = $this->makeAccount('Platform', ['PLATFORM_ADMINISTRATOR'], 'platform@example.test');
    }

    public function test_platform_administrator_creates_a_company_and_invites_its_first_administrator(): void
    {
        Passport::actingAs($this->platformUser);

        $response = $this->postJson('/api/v1/platform/companies', [
            'label' => 'Nile Developments',
            'company_types' => ['Owner'],
            'first_administrator_email' => 'Admin@Nile.Example.Test',
            'first_administrator_label' => 'Nile Admin',
        ])->assertCreated()->assertJsonPath('data.label', 'Nile Developments')->assertJsonPath('data.invited_email', 'admin@nile.example.test');

        $companyId = $response->json('data.company_id');
        $this->assertDatabaseHas('companies', ['id' => $companyId, 'status' => 'active']);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'company.created', 'company_id' => $companyId]);
        $row = DB::table('company_user_invitations')->where('company_id', $companyId)->first();
        self::assertSame('issued', $row->status);
        self::assertSame(['COMPANY_ADMINISTRATOR', 'COMPANY_BILLING_ADMINISTRATOR'], json_decode($row->capabilities, true));
        // Only a hash is stored; the raw token travels only in the email.
        $token = $this->tokenFromMail('admin@nile.example.test');
        self::assertSame(hash('sha256', $token), $row->token_hash);
        self::assertStringNotContainsString($token, (string) json_encode($row));
    }

    public function test_only_platform_administrators_can_create_companies_and_input_is_validated(): void
    {
        $companyAdmin = $this->makeAccount('Owner', ['COMPANY_ADMINISTRATOR'], 'admin@owner.example.test');
        $payload = ['label' => 'X', 'company_types' => ['Owner'], 'first_administrator_email' => 'a@b.example.test', 'first_administrator_label' => 'A'];

        Passport::actingAs($companyAdmin);
        $this->postJson('/api/v1/platform/companies', $payload)->assertForbidden();
        $this->getJson('/api/v1/platform/companies')->assertForbidden();

        Passport::actingAs($this->platformUser);
        $this->postJson('/api/v1/platform/companies', [...$payload, 'company_types' => ['Platform']])->assertUnprocessable();
        $this->postJson('/api/v1/platform/companies', [...$payload, 'first_administrator_email' => 'not-an-email'])->assertUnprocessable();
        $this->postJson('/api/v1/platform/companies', [...$payload, 'unknown' => true])->assertUnprocessable();
        $this->assertDatabaseMissing('companies', ['label' => 'X']);
    }

    public function test_accepting_an_invitation_creates_the_login_account_and_capabilities_once(): void
    {
        $token = $this->inviteOwnerCompany('first@owner.example.test');

        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => 'short'])->assertUnprocessable();
        $this->postJson('/api/v1/invitations/accept', ['token' => str_repeat('x', 48), 'password' => self::STRONG_PASSWORD])->assertNotFound();

        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => self::STRONG_PASSWORD])->assertCreated();

        $user = User::query()->where('email', 'first@owner.example.test')->firstOrFail();
        self::assertTrue(Hash::check(self::STRONG_PASSWORD, $user->password));
        self::assertNotNull($user->email_verified_at);
        $accountId = CustomerAccountLoginIdentity::query()->where('user_id', $user->id)->value('customer_account_id');
        $account = CustomerAccount::query()->findOrFail($accountId);
        self::assertSame('active', $account->status);
        self::assertSame(['COMPANY_ADMINISTRATOR', 'COMPANY_BILLING_ADMINISTRATOR'], $account->company_capabilities);
        $this->assertDatabaseHas('company_user_invitations', ['status' => 'accepted', 'accepted_customer_account_id' => $accountId]);
        $this->assertDatabaseHas('identity_onboarding_audits', ['action' => 'invitation.accepted', 'invitation_id' => DB::table('company_user_invitations')->value('id')]);

        // A token is single use.
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => self::STRONG_PASSWORD])->assertNotFound();
        self::assertSame(1, User::query()->where('email', 'first@owner.example.test')->count());
    }

    public function test_expired_invitations_are_refused_without_creating_accounts(): void
    {
        $token = $this->inviteOwnerCompany('late@owner.example.test');
        DB::table('company_user_invitations')->update(['expires_at' => CarbonImmutable::now()->subMinute()]);

        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => self::STRONG_PASSWORD])->assertStatus(410);
        $this->assertDatabaseMissing('users', ['email' => 'late@owner.example.test']);
    }

    public function test_company_administrator_invites_revokes_and_resends_within_their_own_company(): void
    {
        $admin = $this->acceptedAdmin('boss@owner.example.test');
        Passport::actingAs($admin);

        $this->postJson('/api/v1/company/invitations', [
            'email' => 'pm@owner.example.test', 'account_label' => 'Project Manager', 'capabilities' => ['PLATFORM_ADMINISTRATOR'],
        ])->assertUnprocessable();

        $created = $this->postJson('/api/v1/company/invitations', ['email' => 'pm@owner.example.test', 'account_label' => 'Project Manager'])
            ->assertCreated()->assertJsonPath('data.capabilities', []);
        $firstToken = $this->tokenFromMail('pm@owner.example.test');
        $invitationId = $created->json('data.invitation_id');

        $this->getJson('/api/v1/company/invitations')->assertOk()->assertJsonCount(2, 'data.items');

        // Resending replaces the previous link.
        $this->postJson("/api/v1/company/invitations/{$invitationId}/commands:resend")->assertCreated();
        $secondToken = $this->tokenFromMail('pm@owner.example.test');
        self::assertNotSame($firstToken, $secondToken);
        $this->postJson('/api/v1/invitations/accept', ['token' => $firstToken, 'password' => self::STRONG_PASSWORD])->assertNotFound();

        $latestId = DB::table('company_user_invitations')->where('email', 'pm@owner.example.test')->where('status', 'issued')->value('id');
        $this->postJson("/api/v1/company/invitations/{$latestId}/commands:revoke")->assertOk()->assertJsonPath('data.status', 'revoked');
        $this->postJson('/api/v1/invitations/accept', ['token' => $secondToken, 'password' => self::STRONG_PASSWORD])->assertNotFound();
        $this->assertDatabaseMissing('users', ['email' => 'pm@owner.example.test']);
    }

    public function test_administrators_cannot_touch_other_companies_and_non_administrators_are_denied(): void
    {
        $adminA = $this->acceptedAdmin('a@owner.example.test');
        $this->inviteContractor('c@contractor.example.test');
        $otherInvitationId = DB::table('company_user_invitations')->where('email', 'c@contractor.example.test')->value('id');

        Passport::actingAs($adminA);
        $this->postJson("/api/v1/company/invitations/{$otherInvitationId}/commands:revoke")->assertNotFound();
        $this->postJson("/api/v1/company/invitations/{$otherInvitationId}/commands:resend")->assertNotFound();
        $this->assertDatabaseHas('company_user_invitations', ['id' => $otherInvitationId, 'status' => 'issued']);

        $plain = $this->makeAccount('Owner', [], 'plain@owner.example.test');
        Passport::actingAs($plain);
        $this->postJson('/api/v1/company/invitations', ['email' => 'x@owner.example.test', 'account_label' => 'X'])->assertForbidden();
        $this->getJson('/api/v1/company/invitations')->assertForbidden();
    }

    public function test_administrators_list_the_accounts_of_their_own_company_only(): void
    {
        $admin = $this->acceptedAdmin('lister@owner.example.test');
        $this->inviteContractor('someone@contractor.example.test');
        $plain = $this->makeAccount('Owner', [], 'plain-member@owner.example.test');

        Passport::actingAs($admin);
        $items = $this->getJson('/api/v1/company/members')->assertOk()->json('data.items');
        self::assertSame(['lister@owner.example.test'], array_column($items, 'email'));
        self::assertSame(['COMPANY_ADMINISTRATOR', 'COMPANY_BILLING_ADMINISTRATOR'], $items[0]['capabilities']);

        Passport::actingAs($plain);
        $this->getJson('/api/v1/company/members')->assertForbidden();
    }

    public function test_an_email_cannot_be_invited_twice_across_companies_or_after_registration(): void
    {
        $this->inviteOwnerCompany('shared@example.test');
        Passport::actingAs($this->platformUser);
        $this->postJson('/api/v1/platform/companies', [
            'label' => 'Other Builders', 'company_types' => ['Contractor'],
            'first_administrator_email' => 'shared@example.test', 'first_administrator_label' => 'Shared',
        ])->assertStatus(409);

        $this->makeAccount('Contractor', [], 'taken@example.test');
        $this->postJson('/api/v1/platform/companies', [
            'label' => 'Third Builders', 'company_types' => ['Contractor'],
            'first_administrator_email' => 'taken@example.test', 'first_administrator_label' => 'Taken',
        ])->assertStatus(409);
        $this->assertDatabaseMissing('companies', ['label' => 'Third Builders']);
    }

    public function test_password_reset_is_generic_for_unknown_addresses_and_works_with_a_valid_token(): void
    {
        $user = User::query()->where('email', 'platform@example.test')->firstOrFail();

        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'nobody@example.test'])->assertStatus(202);
        $this->postJson('/api/v1/auth/forgot-password', ['email' => 'platform@example.test'])->assertStatus(202);
        $token = Password::createToken($user);

        $this->postJson('/api/v1/auth/reset-password', ['email' => 'platform@example.test', 'token' => 'wrong', 'password' => self::STRONG_PASSWORD])->assertUnprocessable();
        $this->postJson('/api/v1/auth/reset-password', ['email' => 'platform@example.test', 'token' => $token, 'password' => 'weak'])->assertUnprocessable();
        $this->postJson('/api/v1/auth/reset-password', ['email' => 'platform@example.test', 'token' => $token, 'password' => self::STRONG_PASSWORD])->assertOk();

        self::assertTrue(Hash::check(self::STRONG_PASSWORD, $user->refresh()->password));
        $this->postJson('/api/v1/auth/reset-password', ['email' => 'platform@example.test', 'token' => $token, 'password' => self::STRONG_PASSWORD])->assertUnprocessable();
    }

    public function test_bootstrap_command_invites_a_platform_administrator_who_can_then_administer(): void
    {
        $this->artisan('identity-access:bootstrap-platform-admin', ['email' => 'root@platform.example.test', '--name' => 'Root'])->assertSuccessful();
        $token = $this->tokenFromMail('root@platform.example.test');
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => self::STRONG_PASSWORD])->assertCreated();

        $root = User::query()->where('email', 'root@platform.example.test')->firstOrFail();
        Passport::actingAs($root);
        $this->getJson('/api/v1/platform/companies')->assertOk();
        self::assertTrue(Company::query()->where('company_types', 'like', '%Platform%')->exists());
    }

    private function flushOnboardingThrottle(): void
    {
        Cache::flush();
    }

    /** @param list<string> $capabilities */
    private function makeAccount(string $companyType, array $capabilities, string $email): User
    {
        $company = Company::query()->create([
            'id' => (string) Str::uuid(), 'label' => $companyType.' Co '.substr($email, 0, 6), 'company_types' => [$companyType],
            'status' => 'active', 'record_version' => 1,
        ]);
        $user = User::factory()->create(['email' => $email]);
        $account = CustomerAccount::query()->create([
            'id' => (string) Str::uuid(), 'company_id' => $company->id, 'label' => $email, 'status' => 'active',
            'record_version' => 1, 'company_capabilities' => $capabilities === [] ? null : $capabilities,
        ]);
        CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

        return $user;
    }

    private function inviteOwnerCompany(string $adminEmail): string
    {
        Passport::actingAs($this->platformUser);
        $this->postJson('/api/v1/platform/companies', [
            'label' => 'Owner '.$adminEmail, 'company_types' => ['Owner'],
            'first_administrator_email' => $adminEmail, 'first_administrator_label' => 'Admin',
        ])->assertCreated();

        return $this->tokenFromMail($adminEmail);
    }

    private function inviteContractor(string $adminEmail): string
    {
        Passport::actingAs($this->platformUser);
        $this->postJson('/api/v1/platform/companies', [
            'label' => 'Contractor '.$adminEmail, 'company_types' => ['Contractor'],
            'first_administrator_email' => $adminEmail, 'first_administrator_label' => 'Admin',
        ])->assertCreated();

        return $this->tokenFromMail($adminEmail);
    }

    private function acceptedAdmin(string $email): User
    {
        $token = $this->inviteOwnerCompany($email);
        $this->postJson('/api/v1/invitations/accept', ['token' => $token, 'password' => self::STRONG_PASSWORD])->assertCreated();

        return User::query()->where('email', $email)->firstOrFail();
    }

    private function tokenFromMail(string $email): string
    {
        $found = null;
        Mail::assertQueued(CompanyInvitationMail::class, function (CompanyInvitationMail $mail) use ($email, &$found): bool {
            if (! $mail->hasTo($email)) {
                return false;
            }
            $found = $mail;

            return true;
        });
        // Use the newest queued message for the address.
        $latest = Mail::queued(CompanyInvitationMail::class, fn (CompanyInvitationMail $mail): bool => $mail->hasTo($email))->last();
        self::assertNotNull($latest ?? $found);
        parse_str((string) parse_url(($latest ?? $found)->acceptUrl, PHP_URL_QUERY), $query);

        return (string) $query['token'];
    }
}
