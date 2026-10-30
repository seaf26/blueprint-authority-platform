<?php

namespace App\Modules\Tender\Contracts;

final readonly class TenderClarificationMessage
{
    public function __construct(
        public string $recipient,
        public string $content,
        public string $correlationToken,
    ) {}
}
