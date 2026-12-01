<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

final readonly class ReadDraftContractSiteInspectionSlaConfiguration
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @return array{status:'ready',data:array<string,mixed>}|array{status:'inaccessible'|'not-draft'} */
    public function execute(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        if ($actor === null || $contract === null || $contract->owner_company_id !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }

        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'contract.site-inspection-sla.configure',
            ScopedGrantScope::contract($contract->project_id, $contractId),
            AppointmentRequirement::None,
            now(),
            ['owner-administrator', 'owner-procurement-manager'],
            phase: 'Contracts',
            recordState: $contract->state,
        ));
        if ($roles === []) {
            return ['status' => 'inaccessible'];
        }
        if ($contract->state !== 'Draft' || $contract->site_activation !== 'Locked') {
            return ['status' => 'not-draft'];
        }

        $terms = DB::table('contract_site_inspection_sla_terms')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contract->business_version)
            ->orderByDesc('terms_version')
            ->first();
        $workItems = DB::table('contract_work_items')
            ->where('contract_id', $contractId)
            ->where('contract_business_version', $contract->business_version)
            ->orderBy('item_code')
            ->orderBy('id')
            ->get(['id', 'item_code', 'description', 'inspection_class'])
            ->map(static fn (object $item): array => [
                'work_item_id' => $item->id,
                'item_code' => $item->item_code,
                'display_label' => $item->description,
                'inspection_class' => $item->inspection_class,
            ])->all();

        return ['status' => 'ready', 'data' => [
            'contract_id' => $contract->id,
            'state' => $contract->state,
            'site_activation' => $contract->site_activation,
            'business_version' => (int) $contract->business_version,
            'record_version' => (int) $contract->record_version,
            'sla_terms' => $terms === null ? null : [
                'terms_reference' => [
                    'record_type' => 'contract-site-inspection-sla-terms',
                    'record_id' => $terms->id,
                    'contract_business_version' => (int) $terms->contract_business_version,
                    'terms_version' => (int) $terms->terms_version,
                ],
                'standard_hours' => (string) $terms->standard_hours,
                'complex_hours' => (string) $terms->complex_hours,
            ],
            'work_items' => $workItems,
        ]];
    }
}
