<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Models\BffAuthorizationTransaction;
use Illuminate\Contracts\Encryption\Encrypter;
use Illuminate\Contracts\Encryption\StringEncrypter;
use Illuminate\Database\DatabaseManager;
use Illuminate\Support\Str;
use LogicException;

final readonly class BffAuthorizationTransactionStore
{
    private const TTL_MINUTES = 10;

    public function __construct(
        private DatabaseManager $database,
        private Encrypter $encrypter,
    ) {}

    public function begin(string $opaqueHandle, string $state, string $verifier): void
    {
        $now = now();

        $this->database->transaction(function () use ($opaqueHandle, $state, $verifier, $now): void {
            BffAuthorizationTransaction::query()->updateOrCreate(
                ['opaque_handle_hash' => $this->hash($opaqueHandle)],
                [
                    'id' => (string) Str::uuid(),
                    'state_hash' => $this->hash($state),
                    'verifier_encrypted' => $this->encrypt($verifier),
                    'expires_at' => $now->copy()->addMinutes(self::TTL_MINUTES),
                ],
            );
        });
    }

    public function consume(string $opaqueHandle, string $state): ?string
    {
        return $this->database->transaction(function () use ($opaqueHandle, $state): ?string {
            $transaction = BffAuthorizationTransaction::query()
                ->where('opaque_handle_hash', $this->hash($opaqueHandle))
                ->lockForUpdate()
                ->first();

            if ($transaction === null) {
                return null;
            }

            if ($transaction->expires_at->isPast() || ! hash_equals($transaction->state_hash, $this->hash($state))) {
                $transaction->delete();

                return null;
            }

            $verifier = $this->decrypt($transaction->verifier_encrypted);
            $transaction->delete();

            return $verifier;
        });
    }

    private function hash(string $value): string
    {
        return hash('sha256', $value);
    }

    private function encrypt(string $value): string
    {
        if (! $this->encrypter instanceof StringEncrypter) {
            throw new LogicException('The configured BFF authorization transaction encrypter must support string encryption.');
        }

        return $this->encrypter->encryptString($value);
    }

    private function decrypt(string $value): string
    {
        if (! $this->encrypter instanceof StringEncrypter) {
            throw new LogicException('The configured BFF authorization transaction encrypter must support string encryption.');
        }

        return $this->encrypter->decryptString($value);
    }
}
