<?php

namespace App\Modules\Tender\DTOs;

final readonly class EncryptedTenderFinancialEnvelope
{
    public function __construct(
        public string $ciphertext,
        public string $nonce,
        public string $authenticationTag,
    ) {}
}
