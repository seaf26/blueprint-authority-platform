<?php

namespace App\Modules\Contracts\DTOs;

final readonly class ReportContractDefect implements ContractCompletionCommand
{
    /** @param list<string> $evidenceFileVersionIds */
    public function __construct(public string $certificateId, public int $certificateVersion, public string $description, public string $responsiblePartyReference, public array $evidenceFileVersionIds) {}

    public function action(): string
    {
        return 'report';
    }

    public function facts(): array
    {
        return ['certificate_id' => $this->certificateId, 'certificate_version' => $this->certificateVersion, 'description' => $this->description, 'responsible_party_reference' => $this->responsiblePartyReference, 'evidence_file_version_ids' => $this->evidenceFileVersionIds];
    }
}
