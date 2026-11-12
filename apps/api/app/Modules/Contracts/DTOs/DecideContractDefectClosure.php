<?php

namespace App\Modules\Contracts\DTOs;

final readonly class DecideContractDefectClosure implements ContractCompletionCommand
{
    public function __construct(public string $defectId, public string $decision, public string $reason) {}

    public function action(): string
    {
        return 'close';
    }

    public function facts(): array
    {
        return ['defect_id' => $this->defectId, 'decision' => $this->decision, 'reason' => $this->reason];
    }
}
