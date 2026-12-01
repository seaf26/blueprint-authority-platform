<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ConfigureDraftContractSiteInspectionSla
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @param array{expected_contract_business_version:int,expected_contract_record_version:int,standard_hours:string,complex_hours:string,work_items:list<array{work_item_id:string,inspection_class:string}>} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $contractId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $fingerprint = hash('sha256', json_encode(['contract_id' => $contractId, 'actor_id' => $actor->id, ...$input], JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($user, $actor, $contractId, $commandId, $input, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }

            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($contract->owner_company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, 'contract.site-inspection-sla.configure', ScopedGrantScope::contract($contract->project_id, $contractId),
                AppointmentRequirement::None, now(), ['owner-administrator', 'owner-procurement-manager'], phase: 'Contracts', recordState: $contract->state,
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $prior = DB::table('contract_site_inspection_sla_commands')->where('command_id', $commandId)->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->actor_customer_account_id === $actor->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'data' => json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR)] : ['status' => 'retry-conflict'];
            }
            if ($contract->state !== 'Draft' || $contract->site_activation !== 'Locked') {
                return ['status' => 'not-draft'];
            }
            if ((int) $contract->business_version !== $input['expected_contract_business_version'] || (int) $contract->record_version !== $input['expected_contract_record_version']) {
                return ['status' => 'version-conflict'];
            }

            $items = DB::table('contract_work_items')->where('contract_id', $contractId)->where('contract_business_version', $contract->business_version)->orderBy('id')->lockForUpdate()->get();
            $classes = [];
            foreach ($input['work_items'] as $item) {
                if (isset($classes[$item['work_item_id']])) {
                    return ['status' => 'invalid-items'];
                }
                $classes[$item['work_item_id']] = $item['inspection_class'];
            }
            $ids = $items->pluck('id')->all();
            sort($ids);
            $submittedIds = array_keys($classes);
            sort($submittedIds);
            if ($items->isEmpty() || $ids !== $submittedIds) {
                return ['status' => 'invalid-items'];
            }

            $now = now();
            $newBusinessVersion = (int) $contract->business_version + 1;
            $newRecordVersion = (int) $contract->record_version + 1;
            $termsId = (string) Str::uuid();
            $auditId = (string) Str::uuid();
            $eventId = (string) Str::uuid();
            foreach ($items as $item) {
                DB::table('contract_work_items')->insert([
                    'id' => (string) Str::uuid(), 'project_id' => $item->project_id, 'contract_id' => $contractId, 'contract_business_version' => $newBusinessVersion,
                    'source_file_version_id' => $item->source_file_version_id, 'source_locator' => $item->source_locator, 'item_code' => $item->item_code,
                    'description' => $item->description, 'discipline' => $item->discipline, 'unit' => $item->unit, 'contracted_quantity' => $item->contracted_quantity, 'unit_rate_minor' => $item->unit_rate_minor ?? null,
                    'location' => $item->location, 'inspection_class' => $classes[$item->id], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            }
            DB::table('contract_site_inspection_sla_terms')->insert([
                'id' => $termsId, 'contract_id' => $contractId, 'contract_business_version' => $newBusinessVersion, 'terms_version' => 1,
                'standard_hours' => $input['standard_hours'], 'complex_hours' => $input['complex_hours'], 'created_at' => $now,
            ]);
            DB::table('contracts')->where('id', $contractId)->update(['business_version' => $newBusinessVersion, 'record_version' => $newRecordVersion, 'updated_at' => $now]);
            $termsReference = ['record_type' => 'contract-site-inspection-sla-terms', 'record_id' => $termsId, 'contract_business_version' => $newBusinessVersion, 'terms_version' => 1];
            $data = ['contract_id' => $contractId, 'contract_business_version' => $newBusinessVersion, 'contract_record_version' => $newRecordVersion, 'standard_hours' => $input['standard_hours'], 'complex_hours' => $input['complex_hours'], 'site_activation' => $contract->site_activation, 'terms_reference' => $termsReference, 'audit_id' => $auditId, 'event_id' => $eventId];
            DB::table('contract_site_inspection_sla_commands')->insert(['command_id' => $commandId, 'contract_id' => $contractId, 'project_id' => $contract->project_id, 'actor_customer_account_id' => $actor->id, 'command_fingerprint' => $fingerprint, 'result' => json_encode($data, JSON_THROW_ON_ERROR), 'created_at' => $now]);
            DB::table('contract_site_inspection_sla_audits')->insert(['id' => $auditId, 'event_id' => $eventId, 'contract_id' => $contractId, 'project_id' => $contract->project_id, 'actor_customer_account_id' => $actor->id, 'company_id' => $actor->company_id, 'action' => 'contracts.site-inspection-sla.configured', 'metadata' => json_encode(['commandId' => $commandId, 'contractBusinessVersion' => $newBusinessVersion, 'contractRecordVersion' => $newRecordVersion, 'termsReference' => $termsReference, 'roleReference' => $roles[0]], JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now]);
            DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'contracts.site-inspection-sla.configured', 'schema_version' => 1, 'aggregate_type' => 'contract', 'aggregate_id' => $contractId, 'scope_company_id' => $actor->company_id, 'scope_project_id' => $contract->project_id, 'payload' => json_encode(['kind' => 'contract-business-version-published', 'result' => $data, 'attribution' => ['actorId' => $actor->id, 'roleReference' => $roles[0]]], JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'available_at' => $now, 'created_at' => $now, 'updated_at' => $now]);

            return ['status' => 'created', 'data' => $data];
        }, 3);
    }
}
