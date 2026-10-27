<?php

namespace Tests\Feature\IdentityAccess;

use App\Modules\IdentityAccess\Services\BffAuthorizationTransactionStore;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

final class BffAuthorizationTransactionStoreTest extends TestCase
{
    use RefreshDatabase;

    private const HANDLE = 'h_5ODLjShI4Qd5WjCk7vyG7wdD9PlYtM9mXH3oK9EaeZg';

    private const STATE = 's_5ODLjShI4Qd5WjCk7vyG7wdD9PlYtM9mXH3oK9EaeZg';

    private const VERIFIER = 'v_5ODLjShI4Qd5WjCk7vyG7wdD9PlYtM9XH3oK9EaeZg';

    protected function setUp(): void
    {
        parent::setUp();

        config()->set('identity_access.bff.shared_secret', 'synthetic-bff-test-secret');
    }

    public function test_begin_persists_only_hashed_transaction_identifiers_and_an_encrypted_verifier(): void
    {
        $this->store()->begin(self::HANDLE, self::STATE, self::VERIFIER);

        $this->assertDatabaseHas('identity_bff_authorization_transactions', [
            'opaque_handle_hash' => hash('sha256', self::HANDLE),
            'state_hash' => hash('sha256', self::STATE),
        ]);
        $this->assertDatabaseMissing('identity_bff_authorization_transactions', ['verifier_encrypted' => self::VERIFIER]);
    }

    public function test_matching_state_consumes_the_verifier_once_and_rejects_replay_or_mismatch(): void
    {
        $this->store()->begin(self::HANDLE, self::STATE, self::VERIFIER);

        $this->assertNull($this->store()->consume(self::HANDLE, 'wrong-state'));
        $this->assertDatabaseMissing('identity_bff_authorization_transactions', ['opaque_handle_hash' => hash('sha256', self::HANDLE)]);

        $this->store()->begin(self::HANDLE, self::STATE, self::VERIFIER);
        $this->assertSame(self::VERIFIER, $this->store()->consume(self::HANDLE, self::STATE));
        $this->assertNull($this->store()->consume(self::HANDLE, self::STATE));
    }

    public function test_expired_transaction_cannot_be_consumed(): void
    {
        $this->store()->begin(self::HANDLE, self::STATE, self::VERIFIER);
        $this->travelTo(now()->addMinutes(11));

        $this->assertNull($this->store()->consume(self::HANDLE, self::STATE));
        $this->assertDatabaseMissing('identity_bff_authorization_transactions', ['opaque_handle_hash' => hash('sha256', self::HANDLE)]);
    }

    public function test_internal_bff_routes_require_the_shared_secret_and_never_return_the_verifier_before_consume(): void
    {
        $payload = [
            'opaque_handle' => self::HANDLE,
            'state' => self::STATE,
            'verifier' => self::VERIFIER,
        ];

        $this->postJson('/api/internal/bff/authorization-transactions', $payload)->assertForbidden();

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->postJson('/api/internal/bff/authorization-transactions', $payload)
            ->assertCreated()
            ->assertJsonMissingPath('verifier');

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->postJson('/api/internal/bff/authorization-transactions/'.self::HANDLE.'/consume', ['state' => self::STATE])
            ->assertOk()
            ->assertJsonPath('verifier', self::VERIFIER)
            ->assertJsonMissingPath('state');

        $this->withHeader('X-Identity-Bff-Secret', 'synthetic-bff-test-secret')
            ->postJson('/api/internal/bff/authorization-transactions/'.self::HANDLE.'/consume', ['state' => self::STATE])
            ->assertNotFound();
    }

    private function store(): BffAuthorizationTransactionStore
    {
        return $this->app->make(BffAuthorizationTransactionStore::class);
    }
}
