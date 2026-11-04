<?php

namespace Tests\Feature\IdentityAccess;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Passport\Passport;
use Tests\TestCase;

class ChangeCurrentUserPasswordTest extends TestCase
{
    use RefreshDatabase;

    public function test_authenticated_user_can_change_password_and_all_active_tokens_are_revoked(): void
    {
        $user = User::factory()->create(['password' => 'old synthetic password']);
        $this->createActiveToken($user, 'a', 'b');
        $this->createActiveToken($user, 'c', 'd');
        Passport::actingAs($user);

        $this->postJson('/api/v1/me/password', [
            'current_password' => 'old synthetic password',
            'password' => 'new synthetic password 2026',
            'password_confirmation' => 'new synthetic password 2026',
        ])->assertNoContent();

        $this->assertTrue(Hash::check('new synthetic password 2026', $user->fresh()->getAuthPassword()));
        $this->assertDatabaseHas('oauth_access_tokens', ['id' => str_repeat('a', 40), 'revoked' => true]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['access_token_id' => str_repeat('a', 40), 'revoked' => true]);
        $this->assertDatabaseHas('oauth_access_tokens', ['id' => str_repeat('c', 40), 'revoked' => true]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['access_token_id' => str_repeat('c', 40), 'revoked' => true]);
    }

    public function test_wrong_current_password_is_rejected_without_changing_credentials_or_revoking_tokens(): void
    {
        $user = User::factory()->create(['password' => 'old synthetic password']);
        $this->createActiveToken($user, 'e', 'f');
        Passport::actingAs($user);

        $this->postJson('/api/v1/me/password', [
            'current_password' => 'incorrect synthetic password',
            'password' => 'new synthetic password 2026',
            'password_confirmation' => 'new synthetic password 2026',
        ])->assertUnprocessable()->assertJsonValidationErrors('current_password');

        $this->assertTrue(Hash::check('old synthetic password', $user->fresh()->getAuthPassword()));
        $this->assertDatabaseHas('oauth_access_tokens', ['id' => str_repeat('e', 40), 'revoked' => false]);
        $this->assertDatabaseHas('oauth_refresh_tokens', ['access_token_id' => str_repeat('e', 40), 'revoked' => false]);
    }

    public function test_password_update_requires_authentication_and_a_confirmed_strong_new_password(): void
    {
        $this->postJson('/api/v1/me/password', [
            'current_password' => 'old synthetic password',
            'password' => 'short',
            'password_confirmation' => 'different',
        ])->assertUnauthorized();

        $user = User::factory()->create(['password' => 'old synthetic password']);
        Passport::actingAs($user);

        $this->postJson('/api/v1/me/password', [
            'current_password' => 'old synthetic password',
            'password' => 'short',
            'password_confirmation' => 'different',
        ])->assertUnprocessable()->assertJsonValidationErrors('password');

        $this->assertTrue(Hash::check('old synthetic password', $user->fresh()->getAuthPassword()));
    }

    private function createActiveToken(User $user, string $accessTokenCharacter, string $refreshTokenCharacter): void
    {
        $accessTokenId = str_repeat($accessTokenCharacter, 40);
        Passport::token()->newQuery()->create([
            'id' => $accessTokenId,
            'user_id' => $user->id,
            'client_id' => '10000000-0000-0000-0000-000000000001',
            'name' => 'Synthetic local account session',
            'scopes' => [],
            'revoked' => false,
            'expires_at' => now()->addMinutes(5),
        ]);
        Passport::refreshToken()->newQuery()->create([
            'id' => str_repeat($refreshTokenCharacter, 40),
            'access_token_id' => $accessTokenId,
            'revoked' => false,
            'expires_at' => now()->addMinutes(30),
        ]);
    }
}
