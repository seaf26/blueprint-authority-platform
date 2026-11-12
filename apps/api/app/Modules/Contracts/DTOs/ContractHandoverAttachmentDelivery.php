<?php

namespace App\Modules\Contracts\DTOs;

final readonly class ContractHandoverAttachmentDelivery
{
    /** @param resource $stream
     * @param  array<string,mixed>  $auditContext
     */
    public function __construct(
        public string $deliveryId,
        public string $fileVersionId,
        public string $filename,
        public mixed $stream,
        public int $expectedBytes,
        public array $auditContext,
    ) {}
}
