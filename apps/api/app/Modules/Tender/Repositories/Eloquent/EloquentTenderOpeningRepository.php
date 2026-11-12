<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderOpeningRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderOpeningRepository implements TenderOpeningRepository
{
    public function packageForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages as p')
            ->join('tender_prequalification_configurations as c', 'c.tender_package_id', '=', 'p.id')
            ->where('p.id', $tenderId)->lockForUpdate()
            ->first(['p.id', 'p.project_id', 'p.owner_company_id', 'p.state', 'p.business_version', 'c.bid_deadline', 'c.opening_at']);

        if ($row === null) {
            return null;
        }

        // Deadline extension commands lock the package before appending their immutable version.
        // Read the version head under that same package lock so opening configuration uses the
        // single effective cutoff observed by bid submission and status projections.
        $extendedDeadline = DB::table('tender_bid_deadline_versions')
            ->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')
            ->lockForUpdate()
            ->value('deadline_at');

        return [...(array) $row, 'bid_deadline' => $extendedDeadline ?? $row->bid_deadline];
    }

    public function configurationForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_opening_configurations')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function latestConfigurationForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_opening_configurations')->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function latestConfigurationForRead(string $tenderId): ?array
    {
        $row = DB::table('tender_opening_configurations')->where('tender_package_id', $tenderId)
            ->orderByDesc('business_version')->first();

        return $row === null ? null : (array) $row;
    }

    public function memberForConfiguration(string $configurationId, string $accountId): ?array
    {
        $row = DB::table('tender_opening_committee_members')
            ->where('opening_configuration_id', $configurationId)->where('customer_account_id', $accountId)->first();

        return $row === null ? null : (array) $row;
    }

    public function membersForConfiguration(string $configurationId): array
    {
        return DB::table('tender_opening_committee_members as member')
            ->join('customer_accounts as account', 'account.id', '=', 'member.customer_account_id')
            ->leftJoin('tender_opening_attendance as attendance', function ($join): void {
                $join->on('attendance.opening_configuration_id', '=', 'member.opening_configuration_id')
                    ->on('attendance.customer_account_id', '=', 'member.customer_account_id');
            })
            ->where('member.opening_configuration_id', $configurationId)
            ->orderBy('account.label')
            ->get(['member.customer_account_id', 'account.label', 'member.role_reference', 'attendance.checked_in_at'])
            ->map(static fn (object $row): array => [
                'customer_account_id' => $row->customer_account_id,
                'label' => $row->label,
                'role_reference' => $row->role_reference,
                'checked_in_at' => $row->checked_in_at,
                'checked_in' => $row->checked_in_at !== null,
            ])->all();
    }

    public function attendanceForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_opening_attendance')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function attendanceForMemberForUpdate(string $configurationId, string $accountId): ?array
    {
        $row = DB::table('tender_opening_attendance')->where('opening_configuration_id', $configurationId)
            ->where('customer_account_id', $accountId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function appendConfiguration(array $configuration, array $members): array
    {
        $now = now();
        $id = (string) Str::uuid();
        DB::table('tender_opening_configurations')->insert([
            'id' => $id,
            'tender_package_id' => $configuration['tender_id'],
            'business_version' => $configuration['version'],
            'command_id' => $configuration['command_id'],
            'command_fingerprint' => $configuration['fingerprint'],
            'chair_customer_account_id' => $configuration['chair_account_id'],
            'required_attendance' => $configuration['required_attendance'],
            'opening_at' => $configuration['opening_at'],
            'configured_by_customer_account_id' => $configuration['actor_id'],
            'created_at' => $now,
        ]);
        foreach ($members as $member) {
            DB::table('tender_opening_committee_members')->insert([
                'id' => (string) Str::uuid(), 'opening_configuration_id' => $id,
                'customer_account_id' => $member['customer_account_id'], 'role_reference' => $member['role_reference'],
                'created_at' => $now,
            ]);
        }

        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.opening.configure',
            'actor_customer_account_id' => $configuration['actor_id'], 'company_id' => $configuration['company_id'],
            'project_id' => $configuration['project_id'], 'tender_package_id' => $configuration['tender_id'],
            'metadata' => json_encode([
                'configurationId' => $id, 'businessVersion' => $configuration['version'],
                'chairAccountId' => $configuration['chair_account_id'], 'memberAccountIds' => array_column($members, 'customer_account_id'),
                'requiredAttendance' => $configuration['required_attendance'], 'openingAt' => $configuration['opening_at'],
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $now, 'created_at' => $now,
        ]);

        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => ['recordType' => 'tender.opening-configuration', 'recordId' => $id, 'businessVersion' => $configuration['version']],
            'scope' => ['projectId' => $configuration['project_id'], 'companyId' => $configuration['company_id'], 'tenderId' => $configuration['tender_id']],
            'occurredAt' => $now->toISOString(), 'recordedAt' => $now->toISOString(),
            'attribution' => ['actorId' => $configuration['actor_id'], 'organisationId' => $configuration['company_id'], 'roleReference' => $configuration['role_reference']],
            'correlationId' => (string) Str::uuid(), 'causationId' => $configuration['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.opening.configure', 'result' => ['recordType' => 'tender.opening-configuration', 'recordId' => $id, 'businessVersion' => $configuration['version']]],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'],
            'schema_version' => 2, 'aggregate_type' => 'tender.opening-configuration', 'aggregate_id' => $id,
            'scope_company_id' => $configuration['company_id'], 'scope_project_id' => $configuration['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return [
            'id' => $id, 'version' => $configuration['version'], 'chair_account_id' => $configuration['chair_account_id'],
            'member_account_ids' => array_column($members, 'customer_account_id'),
            'required_attendance' => $configuration['required_attendance'], 'opening_at' => $configuration['opening_at'],
        ];
    }

    public function recordAttendance(array $attendance): array
    {
        $now = now();
        $id = (string) Str::uuid();
        DB::table('tender_opening_attendance')->insert([
            'id' => $id, 'opening_configuration_id' => $attendance['configuration_id'],
            'tender_package_id' => $attendance['tender_id'], 'customer_account_id' => $attendance['account_id'],
            'checked_in_by_user_id' => $attendance['user_id'], 'role_reference' => $attendance['role_reference'],
            'command_id' => $attendance['command_id'], 'command_fingerprint' => $attendance['fingerprint'],
            'checked_in_at' => $now, 'created_at' => $now,
        ]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => 'tender.opening.attend', 'actor_customer_account_id' => $attendance['account_id'],
            'company_id' => $attendance['company_id'], 'project_id' => $attendance['project_id'], 'tender_package_id' => $attendance['tender_id'],
            'metadata' => json_encode(['openingConfigurationId' => $attendance['configuration_id'], 'roleReference' => $attendance['role_reference'], 'checkedInAt' => $now->toISOString()], JSON_THROW_ON_ERROR),
            'occurred_at' => $now, 'created_at' => $now,
        ]);
        $eventId = (string) Str::uuid();
        $event = [
            'eventId' => $eventId, 'eventType' => 'workflow.transition.committed', 'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => ['recordType' => 'tender.opening-attendance', 'recordId' => $id, 'businessVersion' => 1],
            'scope' => ['projectId' => $attendance['project_id'], 'companyId' => $attendance['company_id'], 'tenderId' => $attendance['tender_id']],
            'occurredAt' => $now->toISOString(), 'recordedAt' => $now->toISOString(),
            'attribution' => ['actorId' => $attendance['account_id'], 'organisationId' => $attendance['company_id'], 'roleReference' => $attendance['role_reference']],
            'correlationId' => (string) Str::uuid(), 'causationId' => $attendance['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.opening.attend', 'result' => ['recordType' => 'tender.opening-attendance', 'recordId' => $id, 'businessVersion' => 1]],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => $event['eventType'], 'schema_version' => 2,
            'aggregate_type' => 'tender.opening-attendance', 'aggregate_id' => $id,
            'scope_company_id' => $attendance['company_id'], 'scope_project_id' => $attendance['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now, 'updated_at' => $now,
        ]);

        return ['id' => $id, 'status' => 'checked-in', 'role_reference' => $attendance['role_reference'], 'checked_in_at' => $now->toISOString()];
    }
}
