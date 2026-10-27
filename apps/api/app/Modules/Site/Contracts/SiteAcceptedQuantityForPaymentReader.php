<?php

namespace App\Modules\Site\Contracts;

use App\Modules\Site\DTOs\SiteAcceptedQuantityForPayment;

/** Published read-only port for Payments. Site remains the source of accepted quantity, grade and evidence links. */
interface SiteAcceptedQuantityForPaymentReader
{
    public function findAcceptedQuantity(string $contractId, string $acceptedQuantityId, int $businessVersion, bool $forUpdate = false): ?SiteAcceptedQuantityForPayment;

    /** @return list<SiteAcceptedQuantityForPayment> */
    public function listAcceptedQuantities(string $contractId, int $contractBusinessVersion): array;
}
