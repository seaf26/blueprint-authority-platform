<?php

namespace App\Modules\Contracts\DTOs;

/** A single exact private programme FileVersion already resolved inside contract scope. */
final readonly class ContractProgrammeSourceDelivery
{
    /** @param resource $stream */
    public function __construct(
        public string $deliveryId,
        public string $contractId,
        public string $programmeId,
        public int $businessVersion,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public int $expectedBytes,
        public string $actorAccountId,
        public string $actorCompanyId,
        public int $actorUserId,
        public string $projectId,
    ) {}
}
