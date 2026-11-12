<?php

namespace App\Modules\Contracts\DTOs;

final readonly class RecordContractDefectCorrection implements ContractCompletionCommand
{
    /** @param list<string> $evidenceFileVersionIds */
    public function __construct(public string $defectId, public string $correction, public array $evidenceFileVersionIds) {}

    public function action(): string
    {
        return 'correct';
    }

    public function facts(): array
    {
        return ['defect_id' => $this->defectId, 'correction' => $this->correction, 'evidence_file_version_ids' => $this->evidenceFileVersionIds];
    }
}
