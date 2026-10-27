<?php

namespace App\Modules\Tender\Repositories\Contracts;

interface TenderClarificationRepository
{
    /** @return array<string,mixed>|null */
    public function packageForRead(string $tenderId): ?array;

    /** @return list<array<string,mixed>> */
    public function listForTender(string $tenderId, ?string $requesterAccountId = null): array;
}
