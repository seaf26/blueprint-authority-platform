<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderPackageRepository;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderPackageRepository implements TenderPackageRepository
{
    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_package_commands')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function projectForUpdate(string $projectId): ?array
    {
        $row = DB::table('projects')->where('id', $projectId)->lockForUpdate()->first(['id', 'owner_company_id', 'status']);

        return $row === null ? null : (array) $row;
    }

    public function activeWorkFieldForUpdate(string $workFieldId): bool
    {
        return DB::table('tender_work_fields')
            ->where('id', $workFieldId)
            ->where('active', true)
            ->lockForUpdate()
            ->exists();
    }

    public function activeWorkFields(): array
    {
        return DB::table('tender_work_fields')
            ->where('active', true)
            ->orderBy('label')
            ->get(['id', 'code', 'label'])
            ->map(static fn (object $row): array => [
                'id' => $row->id,
                'code' => $row->code,
                'label' => $row->label,
            ])
            ->all();
    }

    public function controlledFileVersionsForUpdate(string $projectId, array $fileVersionIds): array
    {
        if ($fileVersionIds === []) {
            return [];
        }

        return DB::table('controlled_file_versions')
            ->where('project_id', $projectId)
            ->whereIn('file_version_id', $fileVersionIds)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->lockForUpdate()
            ->get(['file_version_id', 'owning_record_type', 'owning_record_id', 'owning_business_version'])
            ->mapWithKeys(static fn (object $row): array => [$row->file_version_id => (array) $row])
            ->all();
    }

    public function issue(array $facts): array
    {
        $issuedAt = now();
        $sequence = (int) DB::table('tender_packages')
            ->where('project_id', $facts['project_id'])
            ->count() + 1;
        $packageId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $number = sprintf('TND-%s-%03d', $issuedAt->format('Ymd'), $sequence);
        $result = [
            'outcome' => 'committed',
            'result' => ['resultId' => (string) Str::uuid(), 'eventId' => $eventId],
            'record' => ['recordType' => 'tender.package', 'recordId' => $packageId, 'businessVersion' => 1],
            'packageNumber' => $number,
            'issuedAt' => $issuedAt->toIso8601String(),
        ];

        DB::table('tender_packages')->insert([
            'id' => $packageId,
            'project_id' => $facts['project_id'],
            'work_field_id' => $facts['work_field_id'],
            'owner_company_id' => $facts['company_id'],
            'package_number' => $number,
            'scope_kind' => $facts['scope']['kind'],
            'section_refs' => json_encode($facts['scope']['section_refs'], JSON_THROW_ON_ERROR),
            'state' => 'published',
            'alternatives_allowed' => $facts['alternatives_allowed'] ?? false,
            'business_version' => 1,
            'record_version' => 1,
            'published_by_customer_account_id' => $facts['actor_id'],
            'publisher_role_reference' => $facts['role_reference'],
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'issued_at' => $issuedAt,
            'created_at' => $issuedAt,
            'updated_at' => $issuedAt,
        ]);

        DB::table('tender_prequalification_configurations')->insert([
            'id' => (string) Str::uuid(),
            'tender_package_id' => $packageId,
            'initial_deadline' => CarbonImmutable::parse($facts['prequalification']['initial_deadline'])->utc()->format('Y-m-d H:i:s'),
            'resubmission_deadline' => CarbonImmutable::parse($facts['prequalification']['resubmission_deadline'])->utc()->format('Y-m-d H:i:s'),
            'clarification_deadline' => isset($facts['prequalification']['clarification_deadline']) ? CarbonImmutable::parse($facts['prequalification']['clarification_deadline'])->utc()->format('Y-m-d H:i:s') : null,
            'bid_deadline' => CarbonImmutable::parse($facts['bid_deadline'])->utc()->format('Y-m-d H:i:s'),
            'opening_at' => CarbonImmutable::parse($facts['opening_at'])->utc()->format('Y-m-d H:i:s'),
            'bid_bond_required' => $facts['bid_bond_required'],
            'bid_bond_requirement_text' => $facts['bid_bond_requirement_text'],
            'required_evidence_kinds' => json_encode(TenderPrequalificationConfiguration::requiredEvidenceKindsFor($facts['bid_bond_required']), JSON_THROW_ON_ERROR),
            'required_evidence_formats' => json_encode($facts['required_evidence_formats'], JSON_THROW_ON_ERROR),
            'required_evidence_expiry' => json_encode($facts['required_evidence_expiry'], JSON_THROW_ON_ERROR),
            'resubmission_rule' => $facts['prequalification']['resubmission_rule'],
            'configured_by_customer_account_id' => $facts['actor_id'],
            'created_at' => $issuedAt,
        ]);

        foreach ($facts['file_versions'] as $pin) {
            DB::table('tender_package_file_versions')->insert([
                'id' => (string) Str::uuid(),
                'tender_package_id' => $packageId,
                'file_version_id' => $pin['file_version_id'],
                'kind' => $pin['kind'],
                'source_ref' => json_encode($pin['source_ref'], JSON_THROW_ON_ERROR),
                'created_at' => $issuedAt,
            ]);
        }
        foreach ($facts['freeze_refs'] as $freeze) {
            DB::table('tender_package_design_freezes')->insert([
                'id' => (string) Str::uuid(),
                'tender_package_id' => $packageId,
                'discipline' => $freeze['discipline'],
                'design_package_id' => $freeze['package']['recordId'],
                'design_business_version' => $freeze['package']['businessVersion'],
                'included_revisions' => json_encode($freeze['includedRevisions'], JSON_THROW_ON_ERROR),
                'created_at' => $issuedAt,
            ]);
        }
        if ($facts['proposed_penalty_text'] !== null) {
            DB::table('tender_package_penalty_texts')->insert([
                'id' => (string) Str::uuid(),
                'tender_package_id' => $packageId,
                'proposed_text' => $facts['proposed_penalty_text'],
                'created_at' => $issuedAt,
            ]);
        }
        DB::table('tender_package_commands')->insert([
            'command_id' => $facts['command_id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'tender_package_id' => $packageId,
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $issuedAt,
        ]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'tender.publish',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'tender_package_id' => $packageId,
            'metadata' => json_encode([
                'package_number' => $number,
                'scope_kind' => $facts['scope']['kind'],
                'section_refs' => $facts['scope']['section_refs'],
                'design_freeze_refs' => $facts['freeze_refs'],
                'file_version_ids' => array_values(array_map(static fn (array $pin): string => $pin['file_version_id'], $facts['file_versions'])),
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $issuedAt,
            'created_at' => $issuedAt,
        ]);
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => $result['record'],
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id']],
            'occurredAt' => $issuedAt->toISOString(),
            'recordedAt' => $issuedAt->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.publish', 'result' => $result['record'], 'evidenceRefs' => $facts['file_versions']],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => $event['schemaVersion'],
            'aggregate_type' => 'tender.package',
            'aggregate_id' => $packageId,
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $issuedAt,
            'created_at' => $issuedAt,
            'updated_at' => $issuedAt,
        ]);

        return $result;
    }
}
