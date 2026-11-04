<?php

namespace App\Modules\Site\Services;

final readonly class SiteTeamCvDelivery
{
    /**
     * @param  resource  $stream
     * @param  array<string,mixed>  $auditContext
     */
    public function __construct(public string $deliveryId, public string $changeId, public string $fileVersionId, public string $filename, public mixed $stream, public array $auditContext) {}
}
