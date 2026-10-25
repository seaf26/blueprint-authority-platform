<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Models\BffSession;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Encryption\Encrypter;
use Illuminate\Contracts\Encryption\StringEncrypter;
use Illuminate\Database\DatabaseManager;
use Illuminate\Support\Str;
use Laravel\Passport\Passport;
use LogicException;

final readonly class BffSessionStore
{
    public function __construct(
        private DatabaseManager $database,
        private Encrypter $encrypter,
    ) {}

    /** @return array{access_token: string, refresh_token: string, access_token_id: string, access_token_expires_at: CarbonInterface, refresh_token_expires_at: ?CarbonInterface}|null */
    public function find(string $opaqueHandle): ?array
    {
        $session = BffSession::query()->where('opaque_handle_hash', $this->hash($opaqueHandle))->first();

        if ($session === null) {
            return null;
        }

        if (! $this->isActive($session)) {
            if (! $this->canRefresh($session)) {
                $session->delete();
            }

            return null;
        }

        return $this->credentials($session);
    }

    /** @return array{access_token: string, refresh_token: string, access_token_id: string, access_token_expires_at: CarbonInterface, refresh_token_expires_at: ?CarbonInterface}|null */
    public function credentialsForRefresh(string $opaqueHandle): ?array
    {
        $session = BffSession::query()->where('opaque_handle_hash', $this->hash($opaqueHandle))->first();

        if ($session === null || ! $this->canRefresh($session)) {
            $session?->delete();

            return null;
        }

        return $this->credentials($session);
    }

    /** @return array{access_token: string, refresh_token: string, access_token_id: string, access_token_expires_at: CarbonInterface, refresh_token_expires_at: ?CarbonInterface} */
    private function credentials(BffSession $session): array
    {
        return [
            'access_token' => $this->decrypt($session->access_token_encrypted),
            'refresh_token' => $this->decrypt($session->refresh_token_encrypted),
            'access_token_id' => $session->access_token_id,
            'access_token_expires_at' => $session->access_token_expires_at,
            'refresh_token_expires_at' => $session->refresh_token_expires_at,
        ];
    }

    public function put(string $opaqueHandle, string $accessTokenId, string $accessToken, string $refreshToken, CarbonInterface $accessExpiry, ?CarbonInterface $refreshExpiry): void
    {
        $this->database->transaction(function () use ($opaqueHandle, $accessTokenId, $accessToken, $refreshToken, $accessExpiry, $refreshExpiry): void {
            BffSession::query()->updateOrCreate(
                ['opaque_handle_hash' => $this->hash($opaqueHandle)],
                [
                    'id' => (string) Str::uuid(),
                    'access_token_id' => $accessTokenId,
                    'access_token_encrypted' => $this->encrypt($accessToken),
                    'refresh_token_encrypted' => $this->encrypt($refreshToken),
                    'access_token_expires_at' => $accessExpiry,
                    'refresh_token_expires_at' => $refreshExpiry,
                ],
            );
        });
    }

    public function rotate(string $opaqueHandle, string $expectedRefreshToken, string $accessTokenId, string $accessToken, string $refreshToken, CarbonInterface $accessExpiry, ?CarbonInterface $refreshExpiry): bool
    {
        return $this->database->transaction(function () use ($opaqueHandle, $expectedRefreshToken, $accessTokenId, $accessToken, $refreshToken, $accessExpiry, $refreshExpiry): bool {
            $session = BffSession::query()
                ->where('opaque_handle_hash', $this->hash($opaqueHandle))
                ->lockForUpdate()
                ->first();

            if ($session === null || ! hash_equals($this->decrypt($session->refresh_token_encrypted), $expectedRefreshToken)) {
                return false;
            }

            $session->forceFill([
                'access_token_id' => $accessTokenId,
                'access_token_encrypted' => $this->encrypt($accessToken),
                'refresh_token_encrypted' => $this->encrypt($refreshToken),
                'access_token_expires_at' => $accessExpiry,
                'refresh_token_expires_at' => $refreshExpiry,
            ])->save();

            return true;
        });
    }

    public function destroy(string $opaqueHandle): void
    {
        $this->database->transaction(function () use ($opaqueHandle): void {
            $session = BffSession::query()->where('opaque_handle_hash', $this->hash($opaqueHandle))->lockForUpdate()->first();
            if ($session === null) {
                return;
            }

            $token = Passport::token()->newQuery()->find($session->access_token_id);
            $token?->refreshToken()->update(['revoked' => true]);
            $token?->revoke();
            $session->delete();
        });
    }

    private function hash(string $opaqueHandle): string
    {
        return hash('sha256', $opaqueHandle);
    }

    private function encrypt(string $value): string
    {
        if (! $this->encrypter instanceof StringEncrypter) {
            throw new LogicException('The configured BFF session encrypter must support string encryption.');
        }

        return $this->encrypter->encryptString($value);
    }

    private function decrypt(string $value): string
    {
        if (! $this->encrypter instanceof StringEncrypter) {
            throw new LogicException('The configured BFF session encrypter must support string encryption.');
        }

        return $this->encrypter->decryptString($value);
    }

    private function isActive(BffSession $session): bool
    {
        $accessToken = Passport::token()->newQuery()->with('refreshToken')->find($session->access_token_id);

        if ($accessToken === null || $accessToken->revoked || $accessToken->expires_at?->isPast() || $session->access_token_expires_at->isPast()) {
            return false;
        }

        $refreshToken = $accessToken->refreshToken;

        return $refreshToken !== null
            && ! $refreshToken->revoked
            && ! $refreshToken->expires_at?->isPast()
            && ($session->refresh_token_expires_at === null || ! $session->refresh_token_expires_at->isPast());
    }

    private function canRefresh(BffSession $session): bool
    {
        $accessToken = Passport::token()->newQuery()->with('refreshToken')->find($session->access_token_id);

        if ($accessToken === null || $accessToken->revoked) {
            return false;
        }

        $refreshToken = $accessToken->refreshToken;

        return $refreshToken !== null
            && ! $refreshToken->revoked
            && ! $refreshToken->expires_at?->isPast()
            && ($session->refresh_token_expires_at === null || ! $session->refresh_token_expires_at->isPast());
    }
}
