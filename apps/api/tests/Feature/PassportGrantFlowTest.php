<?php

namespace Tests\Feature;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use DateInterval;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\File;
use Laravel\Passport\ClientRepository;
use Laravel\Passport\Passport;
use Tests\TestCase;

class PassportGrantFlowTest extends TestCase
{
    use RefreshDatabase;

    private string $passportTestKeyPath;

    private const COMPANY_ID = '90000000-0000-0000-0000-000000000001';

    private const CUSTOMER_ACCOUNT_ID = '91000000-0000-0000-0000-000000000001';

    protected function setUp(): void
    {
        parent::setUp();

        $this->passportTestKeyPath = sys_get_temp_dir().'/passport-test-'.bin2hex(random_bytes(16));
        mkdir($this->passportTestKeyPath, 0700, true);
        Passport::loadKeysFrom($this->passportTestKeyPath);
        Artisan::call('passport:keys');
    }

    protected function tearDown(): void
    {
        Passport::loadKeysFrom(storage_path());
        File::deleteDirectory($this->passportTestKeyPath);

        parent::tearDown();
    }

    public function test_password_login_issues_a_bearer_token_that_authenticates_the_mapped_customer(): void
    {
        $user = $this->mappedUser();

        $tokens = $this->passwordTokensFor($user);

        $this->withToken($tokens['access_token'])
            ->getJson('/api/v1/me')
            ->assertOk()
            ->assertJsonPath('data.id', self::CUSTOMER_ACCOUNT_ID);
    }

    public function test_refresh_tokens_rotate_and_a_replayed_or_revoked_refresh_token_is_rejected(): void
    {
        $user = $this->mappedUser();
        $client = app(ClientRepository::class)->createPasswordGrantClient('Test password client', 'users', true);
        $tokens = $this->passwordTokensFor($user, $client->id, $client->plainSecret);

        $rotated = $this->postJson('/oauth/token', [
            'grant_type' => 'refresh_token',
            'refresh_token' => $tokens['refresh_token'],
            'client_id' => $client->id,
            'client_secret' => $client->plainSecret,
        ]);

        $rotated->assertOk()->assertJsonStructure(['access_token', 'refresh_token', 'expires_in']);
        $this->assertDatabaseCount('oauth_refresh_tokens', 2);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['revoked' => true]);

        $this->postJson('/oauth/token', [
            'grant_type' => 'refresh_token',
            'refresh_token' => $tokens['refresh_token'],
            'client_id' => $client->id,
            'client_secret' => $client->plainSecret,
        ])->assertStatus(400);
    }

    public function test_authorization_code_pkce_s256_exchanges_only_with_its_matching_verifier(): void
    {
        $user = User::factory()->create();
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
            'Test PKCE client',
            ['https://next.example.test/oauth/callback'],
            false,
        );
        $verifier = str_repeat('a', 64);
        $code = $this->authorizationCodeFor($user, $client->id, $verifier);

        $this->postJson('/oauth/token', [
            'grant_type' => 'authorization_code',
            'client_id' => $client->id,
            'redirect_uri' => 'https://next.example.test/oauth/callback',
            'code' => $code,
            'code_verifier' => str_repeat('b', 64),
        ])->assertStatus(400);

        $code = $this->authorizationCodeFor($user, $client->id, $verifier);

        $this->postJson('/oauth/token', [
            'grant_type' => 'authorization_code',
            'client_id' => $client->id,
            'redirect_uri' => 'https://next.example.test/oauth/callback',
            'code' => $code,
            'code_verifier' => $verifier,
        ])->assertOk()->assertJsonStructure(['access_token', 'refresh_token', 'expires_in']);
    }

    public function test_authorization_code_flow_rejects_non_s256_pkce_methods(): void
    {
        $user = User::factory()->create();
        $client = app(ClientRepository::class)->createAuthorizationCodeGrantClient(
            'Test PKCE client',
            ['https://next.example.test/oauth/callback'],
            false,
        );

        $this->actingAs($user, 'web')->get('/oauth/authorize?'.http_build_query([
            'client_id' => $client->id,
            'redirect_uri' => 'https://next.example.test/oauth/callback',
            'response_type' => 'code',
            'code_challenge' => str_repeat('a', 64),
            'code_challenge_method' => 'plain',
        ]))->assertStatus(400);

        $this->actingAs($user, 'web')->get('/oauth/authorize?'.http_build_query([
            'client_id' => $client->id,
            'redirect_uri' => 'https://next.example.test/oauth/callback',
            'response_type' => 'code',
            'code_challenge' => str_repeat('a', 64),
        ]))->assertStatus(400);
    }

    public function test_logout_revokes_the_current_access_and_refresh_tokens(): void
    {
        $tokens = $this->passwordTokensFor($this->mappedUser());

        $this->withToken($tokens['access_token'])
            ->postJson('/api/v1/session/logout')
            ->assertNoContent();

        $this->withToken($tokens['access_token'])->getJson('/api/v1/me')->assertUnauthorized();
        $this->assertDatabaseHas('oauth_access_tokens', ['revoked' => true]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['revoked' => true]);
    }

    public function test_an_expired_bearer_token_is_rejected_before_current_grants_are_evaluated(): void
    {
        Passport::tokensExpireIn(new DateInterval('PT0S'));
        $tokens = $this->passwordTokensFor($this->mappedUser());

        $this->withToken($tokens['access_token'])->getJson('/api/v1/me')->assertUnauthorized();
    }

    /** @return array{access_token: string, refresh_token: string, expires_in: int} */
    private function passwordTokensFor(User $user, ?string $clientId = null, ?string $clientSecret = null): array
    {
        if ($clientId === null || $clientSecret === null) {
            $client = app(ClientRepository::class)->createPasswordGrantClient('Test password client', 'users', true);
            $clientId = $client->id;
            $clientSecret = $client->plainSecret;
        }

        /** @var array{access_token: string, refresh_token: string, expires_in: int} $tokens */
        $tokens = $this->postJson('/oauth/token', [
            'grant_type' => 'password',
            'client_id' => $clientId,
            'client_secret' => $clientSecret,
            'username' => $user->email,
            'password' => 'correct-password',
        ])->assertOk()->json();

        return $tokens;
    }

    private function authorizationCodeFor(User $user, string $clientId, string $verifier): string
    {
        $challenge = rtrim(strtr(base64_encode(hash('sha256', $verifier, true)), '+/', '-_'), '=');
        $response = $this->actingAs($user, 'web')->get('/oauth/authorize?'.http_build_query([
            'client_id' => $clientId,
            'redirect_uri' => 'https://next.example.test/oauth/callback',
            'response_type' => 'code',
            'state' => 'test-state',
            'code_challenge' => $challenge,
            'code_challenge_method' => 'S256',
        ]));

        $response->assertOk();
        preg_match('/name="auth_token" value="([^"]+)"/', $response->getContent(), $matches);
        $this->assertArrayHasKey(1, $matches);

        $approval = $this->post('/oauth/authorize', [
            '_token' => csrf_token(),
            'auth_token' => $matches[1],
        ]);

        $approval->assertRedirect();
        $query = [];
        parse_str((string) parse_url($approval->headers->get('Location'), PHP_URL_QUERY), $query);

        $this->assertSame('test-state', $query['state'] ?? null);
        $this->assertIsString($query['code'] ?? null);

        return $query['code'];
    }

    private function mappedUser(): User
    {
        $user = User::factory()->create([
            'password' => 'correct-password',
        ]);
        Company::query()->create([
            'id' => self::COMPANY_ID,
            'label' => 'Synthetic Customer Company',
            'company_types' => ['Client'],
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccount::query()->create([
            'id' => self::CUSTOMER_ACCOUNT_ID,
            'company_id' => self::COMPANY_ID,
            'label' => 'Synthetic Customer User',
            'status' => 'active',
            'record_version' => 1,
        ]);
        CustomerAccountLoginIdentity::query()->create([
            'customer_account_id' => self::CUSTOMER_ACCOUNT_ID,
            'user_id' => $user->id,
        ]);

        return $user;
    }
}
