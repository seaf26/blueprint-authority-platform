<?php

namespace App\Modules\Contracts\DTOs;

final readonly class ConfigureContractCompletion implements ContractCompletionCommand
{
    public function __construct(
        public int $expectedRecordVersion,
        public ?int $defectsLiabilityDurationDays,
        public ?string $defectClosureAuthorityRoleId,
    ) {}

    public function action(): string
    {
        return 'configure';
    }

    public function facts(): array
    {
        return [
            'expected_configuration_record_version' => $this->expectedRecordVersion,
            'defects_liability_duration_days' => $this->defectsLiabilityDurationDays,
            'defect_closure_authority_role_id' => $this->defectClosureAuthorityRoleId,
        ];
    }
}
