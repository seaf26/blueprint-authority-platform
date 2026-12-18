<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\Tender\Access\TenderAccess;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderRegistrationRepository implements TenderRegistrationRepository
{
    public function publishedOpportunitiesForCompany(string $companyId): array
    {
        return TenderAccess::visibleTo(DB::table('tender_packages as package'), $companyId)
            ->join('projects', 'projects.id', '=', 'package.project_id')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->leftJoin('tender_registrations as registration', function ($join) use ($companyId): void {
                $join->on('registration.tender_package_id', '=', 'package.id')
                    ->where('registration.company_id', '=', $companyId);
            })
            ->where('package.state', 'published')
            ->orderByDesc('package.issued_at')
            ->get([
                'package.id as tender_id', 'package.project_id', 'package.package_number',
                'package.scope_kind', 'package.section_refs', 'package.business_version',
                'package.record_version', 'package.issued_at', 'projects.label as project_label',
                'configuration.initial_deadline', 'configuration.resubmission_deadline',
                'configuration.bid_deadline', 'configuration.required_evidence_kinds',
                'configuration.required_evidence_formats', 'configuration.required_evidence_expiry',
                'registration.id as registration_id',
            ])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function tenderForUpdate(string $tenderId): ?array
    {
        $row = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_registration_commands')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function registrationForCompanyForUpdate(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_registrations')
            ->where('tender_package_id', $tenderId)
            ->where('company_id', $companyId)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function registrationEventForUpdate(string $registrationId, string $eventId): ?array
    {
        $row = DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('aggregate_type', 'tender.registration')
            ->where('aggregate_id', $registrationId)
            ->lockForUpdate()
            ->first();

        return $row === null ? null : (array) $row;
    }

    public function registrationUploadContext(string $tenderId, string $registrationId): ?array
    {
        $row = DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)
            ->where('registration.id', $registrationId)
            ->first([
                'registration.id as registration_id',
                'registration.company_id as registration_company_id',
                'registration.state as registration_state',
                'registration.business_version as registration_business_version',
                'registration.tender_package_id',
                'package.project_id',
                'package.owner_company_id',
                'package.state as package_state',
                'package.business_version as package_business_version',
                'configuration.required_evidence_kinds',
                'configuration.required_evidence_formats',
                'configuration.required_evidence_expiry',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function recordEvidenceUpload(
        string $tenderId,
        string $registrationId,
        string $projectId,
        string $companyId,
        string $actorId,
        string $roleReference,
        string $commandId,
        FileVersionMetadata $metadata,
    ): void {
        $at = now();
        $eventId = (string) Str::uuid();
        $record = [
            'recordType' => 'tender.prequalification-evidence',
            'recordId' => $metadata->id,
            'businessVersion' => $metadata->evidenceRef['owningBusinessVersion']['businessVersion'],
        ];
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'tender.prequalification.evidence-upload',
            'actor_customer_account_id' => $actorId,
            'company_id' => $companyId,
            'project_id' => $projectId,
            'tender_package_id' => $tenderId,
            'metadata' => json_encode([
                'registrationId' => $registrationId,
                'evidenceKind' => $metadata->evidenceKind,
                'evidenceRef' => $metadata->evidenceRef,
                'serverRecordedAt' => $metadata->serverRecordedAt,
            ], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => $record,
            'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'tenderId' => $tenderId],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $actorId, 'organisationId' => $companyId, 'roleReference' => $roleReference],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $commandId,
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'tender.prequalification.evidence-upload',
                'result' => $record,
                'evidenceRefs' => [$metadata->evidenceRef],
                'registrationId' => $registrationId,
                'evidenceKind' => $metadata->evidenceKind,
            ],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => 2,
            'aggregate_type' => $record['recordType'],
            'aggregate_id' => $metadata->id,
            'scope_company_id' => $companyId,
            'scope_project_id' => $projectId,
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }

    public function register(array $facts): array
    {
        $at = now();
        $registrationId = (string) Str::uuid();
        $resultId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $record = ['recordType' => 'tender.registration', 'recordId' => $registrationId, 'businessVersion' => 1];
        $result = ['outcome' => 'committed', 'resultId' => $resultId, 'eventId' => $eventId];

        DB::table('tender_registrations')->insert([
            'id' => $registrationId,
            'tender_package_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'],
            'company_id' => $facts['company_id'],
            'representative_customer_account_id' => $facts['actor_id'],
            'state' => 'registered',
            'business_version' => 1,
            'record_version' => 1,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        DB::table('tender_registration_commands')->insert([
            'command_id' => $facts['command_id'],
            'tender_package_id' => $facts['tender_id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'registration_id' => $registrationId,
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'tender.register',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['registrationId' => $registrationId, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
        ]);
        $event = [
            'eventId' => $eventId,
            'eventType' => 'workflow.transition.committed',
            'schemaVersion' => 2,
            'producer' => ['name' => 'tender', 'version' => '1.0.0'],
            'source' => $record,
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['company_id'], 'tenderId' => $facts['tender_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => ['kind' => 'workflow-transition', 'transition' => 'tender.register', 'result' => $record, 'evidenceRefs' => []],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => 2,
            'aggregate_type' => 'tender.registration',
            'aggregate_id' => $registrationId,
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);

        return ['result' => $result, 'record' => $record];
    }
}
