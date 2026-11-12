<?php

namespace App\Modules\Contracts\DTOs;

final readonly class IssueContractCompletionCertificate implements ContractCompletionCommand
{
    /**
     * @param  list<string>  $outstandingItems
     * @param  list<string>  $evidenceFileVersionIds
     */
    public function __construct(public int $expectedContractRecordVersion, public string $effectiveDate, public array $outstandingItems, public array $evidenceFileVersionIds) {}

    public function action(): string
    {
        return 'issue';
    }

    public function facts(): array
    {
        return ['expected_contract_record_version' => $this->expectedContractRecordVersion, 'effective_date' => $this->effectiveDate, 'outstanding_items' => $this->outstandingItems, 'evidence_file_version_ids' => $this->evidenceFileVersionIds];
    }
}
