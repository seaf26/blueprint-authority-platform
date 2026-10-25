<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use App\Modules\IdentityAccess\Models\BffSession;
use App\Modules\IdentityAccess\Services\BffSessionStore;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Passport\Passport;
use Laravel\Passport\Token;
use Tests\TestCase;

class BffSessionStoreTest extends TestCase
{
    use RefreshDatabase;

    private const HANDLE = 's_5ODLjShI4Qd5WjCk7vyG7wdD9PlYtM9mXH3oK9EaeZg';

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('identity_access.bff.shared_secret', 'synthetic-bff-test-secret');
    }

    public function test_the_session_status_endpoint_never_serializes_passport_credentials(): void
    {
        $accessToken = $this->currentAccessToken();

        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );

        $stored = BffSession::query()->sole();
        $this->assertNotSame('synthetic-access-token', $stored->access_token_encrypted);
        $this->assertNotSame('synthetic-refresh-token', $stored->refresh_token_encrypted);
        $this->assertDatabaseMissing('identity_bff_sessions', ['access_token_encrypted' => 'synthetic-access-token']);
        $this->assertDatabaseMissing('identity_bff_sessions', ['refresh_token_encrypted' => 'synthetic-refresh-token']);

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE)
            ->assertOk()
            ->assertJsonPath('active', true)
            ->assertJsonMissingPath('access_token')
            ->assertJsonMissingPath('refresh_token');
    }

    public function test_a_revoked_passport_access_token_invalidates_its_bff_session_status(): void
    {
        $accessToken = $this->currentAccessToken();

        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );
        $accessToken->revoke();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE)
            ->assertNotFound();
    }

    public function test_a_revoked_passport_refresh_token_invalidates_its_bff_session_status(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );
        Passport::refreshToken()->newQuery()->where('access_token_id', $accessToken->id)->update(['revoked' => true]);

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE)
            ->assertNotFound();
    }

    public function test_an_expired_bff_session_is_not_reported_as_authenticated(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->subSecond(),
            now()->addMinutes(30),
        );

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE)
            ->assertNotFound();
    }

    public function test_an_expired_access_token_remains_available_for_server_side_refresh_rotation(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->subSecond(),
            now()->addMinutes(30),
        );

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE.'/credentials')
            ->assertOk()
            ->assertJsonPath('refresh_token', 'synthetic-refresh-token');
    }

    public function test_credential_reads_are_restricted_to_the_internal_bff_secret_boundary(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );

        $this->getJson('/api/internal/bff/sessions/'.self::HANDLE.'/credentials')->assertForbidden();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE.'/credentials')
            ->assertOk()
            ->assertJsonPath('access_token', 'synthetic-access-token')
            ->assertJsonPath('refresh_token', 'synthetic-refresh-token');
    }

    public function test_rotation_rejects_a_stale_refresh_token_and_cannot_restore_it(): void
    {
        $oldAccessToken = $this->currentAccessToken('a', 'b');
        $newAccessToken = $this->currentAccessToken('c', 'd');
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $oldAccessToken->id,
            'synthetic-old-access-token',
            'synthetic-old-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );

        $request = [
            'access_token_id' => $newAccessToken->id,
            'access_token' => 'synthetic-new-access-token',
            'refresh_token' => 'synthetic-new-refresh-token',
            'access_token_expires_at' => now()->addMinutes(5)->toIso8601String(),
            'refresh_token_expires_at' => now()->addMinutes(30)->toIso8601String(),
        ];

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->putJson('/api/internal/bff/sessions/'.self::HANDLE, $request + ['expected_refresh_token' => 'stale-refresh-token'])
            ->assertConflict();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->putJson('/api/internal/bff/sessions/'.self::HANDLE, $request + ['expected_refresh_token' => 'synthetic-old-refresh-token'])
            ->assertOk();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->putJson('/api/internal/bff/sessions/'.self::HANDLE, $request + ['expected_refresh_token' => 'synthetic-old-refresh-token'])
            ->assertConflict();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->getJson('/api/internal/bff/sessions/'.self::HANDLE.'/credentials')
            ->assertOk()
            ->assertJsonPath('refresh_token', 'synthetic-new-refresh-token');
    }

    public function test_rotation_rejects_an_unknown_replacement_access_token(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-old-access-token',
            'synthetic-old-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->putJson('/api/internal/bff/sessions/'.self::HANDLE, [
                'expected_refresh_token' => 'synthetic-old-refresh-token',
                'access_token_id' => 'unknown-access-token',
                'access_token' => 'synthetic-new-access-token',
                'refresh_token' => 'synthetic-new-refresh-token',
                'access_token_expires_at' => now()->addMinutes(5)->toIso8601String(),
            ])
            ->assertUnprocessable();
    }

    public function test_destroy_revokes_the_linked_passport_tokens_and_removes_the_bff_session(): void
    {
        $accessToken = $this->currentAccessToken();
        app(BffSessionStore::class)->put(
            self::HANDLE,
            $accessToken->id,
            'synthetic-access-token',
            'synthetic-refresh-token',
            now()->addMinutes(5),
            now()->addMinutes(30),
        );

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->deleteJson('/api/internal/bff/sessions/'.self::HANDLE)
            ->assertOk();

        $this->assertDatabaseHas('oauth_access_tokens', ['id' => $accessToken->id, 'revoked' => true]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['access_token_id' => $accessToken->id, 'revoked' => true]);
        $this->assertDatabaseMissing('identity_bff_sessions', ['access_token_id' => $accessToken->id]);
    }

    private function currentAccessToken(string $accessTokenCharacter = 'a', string $refreshTokenCharacter = 'b'): Token
    {
        $user = User::factory()->create();
        $accessToken = Passport::token()->newQuery()->create([
            'id' => str_repeat($accessTokenCharacter, 40),
            'user_id' => $user->id,
            'client_id' => '10000000-0000-0000-0000-000000000001',
            'name' => 'Synthetic BFF token',
            'scopes' => [],
            'revoked' => false,
            'expires_at' => now()->addMinutes(5),
        ]);
        Passport::refreshToken()->newQuery()->create([
            'id' => str_repeat($refreshTokenCharacter, 40),
            'access_token_id' => $accessToken->id,
            'revoked' => false,
            'expires_at' => now()->addMinutes(30),
        ]);

        return $accessToken;
    }
}
