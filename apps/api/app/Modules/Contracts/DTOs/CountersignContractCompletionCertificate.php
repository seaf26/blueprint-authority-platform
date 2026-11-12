<?php

namespace App\Modules\Contracts\DTOs;

final readonly class CountersignContractCompletionCertificate implements ContractCompletionCommand
{
    public function __construct(public string $certificateId, public int $certificateVersion) {}

    public function action(): string
    {
        return 'countersign';
    }

    public function facts(): array
    {
        return ['certificate_id' => $this->certificateId, 'certificate_version' => $this->certificateVersion];
    }
}
