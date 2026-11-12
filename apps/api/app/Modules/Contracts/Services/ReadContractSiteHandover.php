<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\ContractSiteHandoverRepository;

final readonly class ReadContractSiteHandover
{
    public function __construct(
        private ReadScopedContract $contracts,
        private ContractSiteHandoverRepository $handovers,
    ) {}

    /** @return array<string,mixed>|null */
    public function execute(User $user, string $contractId): ?array
    {
        $contract = $this->contracts->execute($user, $contractId);
        if ($contract === null) {
            return null;
        }

        $handover = $this->handovers->currentHandover($contractId);
        if ($handover === null) {
            return [
                'contract_id' => $contractId,
                'contract_state' => $contract['state'],
                'contract_record_version' => $contract['record_version'],
                'programme_status' => $contract['programme_status'],
                'site_activation' => $contract['site_activation'],
                'handover' => null,
            ];
        }

        return [
            'contract_id' => $contractId,
            'contract_state' => $contract['state'],
            'contract_record_version' => $contract['record_version'],
            'programme_status' => $contract['programme_status'],
            'site_activation' => $contract['site_activation'],
            'handover' => [
                'id' => $handover['handover_id'],
                'business_version' => (int) $handover['business_version'],
                'contract_business_version' => (int) $handover['contract_business_version'],
                'inspection_date' => $handover['inspection_date'],
                'effective_date' => $handover['effective_date'],
                'site_conditions' => $handover['site_conditions'],
                'constraints' => $handover['constraints'],
                'observations' => $handover['observations'],
                'designated_owner_project_manager_id' => $handover['designated_owner_project_manager_id'],
                'designated_contractor_site_manager_id' => $handover['designated_contractor_site_manager_id'],
                'designated_resident_engineer_id' => $handover['created_by_customer_account_id'],
                'signatures' => $this->handovers->signatures($handover['id']),
                'attachments' => $this->handovers->attachments($handover['id']),
                'attachment_ready' => $this->handovers->hasEligibleCurrentAttachment(
                    $handover['id'], $contractId, $handover['project_id'], $handover['handover_id'], (int) $handover['business_version'],
                ),
            ],
        ];
    }
}
