<?php

namespace App\Modules\Tender\Services;

use App\Modules\Tender\DTOs\EncryptedTenderFinancialEnvelope;
use RuntimeException;

final readonly class TenderFinancialEnvelopeCipher
{
    private const CIPHER = 'aes-256-gcm';

    private const NONCE_LENGTH = 12;

    private const TAG_LENGTH = 16;

    public function seal(
        string $plaintext,
        string $tenderId,
        string $projectId,
        string $companyId,
        string $draftId,
        string $registrationId,
    ): EncryptedTenderFinancialEnvelope
    {
        $key = $this->key();
        $nonce = random_bytes(self::NONCE_LENGTH);
        $tag = '';
        $ciphertext = openssl_encrypt(
            $plaintext,
            self::CIPHER,
            $key,
            OPENSSL_RAW_DATA,
            $nonce,
            $tag,
            self::associatedData($tenderId, $projectId, $companyId, $draftId, $registrationId),
            self::TAG_LENGTH,
        );
        if (! is_string($ciphertext) || strlen($tag) !== self::TAG_LENGTH) {
            throw new RuntimeException('Tender financial-envelope encryption failed.');
        }

        return new EncryptedTenderFinancialEnvelope($ciphertext, $nonce, $tag);
    }

    /** Reconstructed by a future opening path from the immutable envelope scope columns. */
    public static function associatedData(
        string $tenderId,
        string $projectId,
        string $companyId,
        string $draftId,
        string $registrationId,
    ): string
    {
        return json_encode([
            'purpose' => 'blueprint-authority:tender-financial-envelope:v2',
            'tenderPackageId' => $tenderId,
            'projectId' => $projectId,
            'companyId' => $companyId,
            'draftId' => $draftId,
            'registrationId' => $registrationId,
        ], JSON_THROW_ON_ERROR);
    }

    private function key(): string
    {
        $configured = config('tender.financial_envelope_key');
        $key = is_string($configured) ? base64_decode($configured, true) : false;
        if ($key === false || strlen($key) !== 32) {
            throw new TenderFinancialEnvelopeKeyUnavailable;
        }

        return $key;
    }
}
