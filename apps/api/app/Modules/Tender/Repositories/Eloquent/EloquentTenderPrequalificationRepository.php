<?php

namespace App\Modules\Tender\Repositories\Eloquent;

use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class EloquentTenderPrequalificationRepository implements TenderPrequalificationRepository
{
    public function registeredTendersForCompany(string $companyId): array
    {
        return DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('registration.company_id', $companyId)
            ->where('registration.state', 'registered')
            ->where('package.state', 'published')
            ->orderByDesc('package.issued_at')
            ->orderBy('package.id')
            ->get([
                'registration.id as registration_id',
                'registration.company_id',
                'registration.project_id',
                'registration.record_version as registration_record_version',
                'registration.business_version as registration_business_version',
                'registration.state as registration_state',
                'package.id as tender_id',
                'package.package_number',
                'package.business_version as package_business_version',
                'configuration.initial_deadline',
            ])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function publishedTendersForOwner(string $ownerCompanyId): array
    {
        return DB::table('tender_packages as package')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.owner_company_id', $ownerCompanyId)
            ->where('package.state', 'published')
            ->orderByDesc('package.issued_at')
            ->orderBy('package.id')
            ->get([
                'package.id as tender_id',
                'package.project_id',
                'package.package_number',
                'package.business_version as package_business_version',
                'configuration.initial_deadline',
                'configuration.opening_at',
            ])
            // The opening time can be moved later in the opening setup (new versions appended): show the latest one.
            ->map(static function (object $row): array {
                $latest = DB::table('tender_opening_configurations')->where('tender_package_id', $row->tender_id)
                    ->orderByDesc('business_version')->value('opening_at');
                if ($latest !== null) {
                    $row->opening_at = $latest;
                }

                return (array) $row;
            })
            ->all();
    }

    public function submissionContext(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)
            ->where('registration.company_id', $companyId)
            ->first([
                'registration.id as registration_id',
                'registration.company_id',
                'registration.project_id',
                'registration.business_version as registration_business_version',
                'registration.record_version as registration_record_version',
                'registration.state as registration_state',
                'package.id as tender_id',
                'package.owner_company_id',
                'package.state as package_state',
                'package.business_version as package_business_version',
                'configuration.initial_deadline',
                'configuration.resubmission_deadline',
                'configuration.id as requirements_version_id',
                'configuration.resubmission_rule',
                'configuration.bid_deadline',
                'configuration.required_evidence_kinds',
                'configuration.required_evidence_formats',
                'configuration.required_evidence_expiry',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function evaluationContext(string $tenderId, string $ownerCompanyId): ?array
    {
        $row = DB::table('tender_packages as package')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)
            ->where('package.owner_company_id', $ownerCompanyId)
            ->where('package.state', 'published')
            ->first([
                'package.id as tender_id', 'package.project_id',
                'package.owner_company_id', 'package.business_version as package_business_version', 'configuration.id as requirements_version_id',
            ]);

        return $row === null ? null : (array) $row;
    }

    /**
     * @param  list<string>|null  $candidateAttemptIds
     * @return list<array<string,mixed>>
     */
    public function submittedAttemptsForEvaluation(string $tenderId, ?array $candidateAttemptIds = null): array
    {
        if ($candidateAttemptIds === []) {
            return [];
        }

        $query = DB::table('tender_prequalification_attempts as attempt')
            ->join('tender_registrations as registration', 'registration.id', '=', 'attempt.registration_id')
            ->where('attempt.tender_package_id', $tenderId)
            ->where('attempt.status', 'submitted')
            ->whereNotExists(static function ($query): void {
                $query->selectRaw('1')
                    ->from('tender_prequalification_decisions as decision')
                    ->whereColumn('decision.attempt_id', 'attempt.id');
            });

        if ($candidateAttemptIds !== null) {
            $query->whereIn('attempt.id', $candidateAttemptIds);
        }

        return $query->orderBy('attempt.submitted_at')
            ->orderBy('attempt.id')
            ->get([
                'attempt.id as attempt_id',
                'attempt.registration_id',
                'attempt.company_id',
                'attempt.attempt_number',
                'attempt.package_business_version',
                'attempt.registration_business_version',
                'attempt.evidence_pins',
                'registration.business_version as current_registration_business_version',
                'registration.record_version as current_registration_record_version',
                'attempt.submitted_at',
                'registration.state as registration_state',
            ])
            ->filter(static fn (object $row): bool => $row->registration_state === 'registered')
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function activeCriteriaStandardForEvaluation(string $projectId, string $workFieldId): ?array
    {
        $row = DB::table('tender_project_field_criteria as assignment')
            ->join('tender_qualification_criteria_standards as standard', function ($join): void {
                $join->on('standard.id', '=', 'assignment.criteria_id')
                    ->on('standard.version', '=', 'assignment.criteria_version');
            })
            ->where('assignment.project_id', $projectId)
            ->where('assignment.work_field_id', $workFieldId)
            ->where('standard.active', true)
            ->first(['standard.id', 'standard.version', 'standard.standard_document']);

        return $row === null ? null : [
            'id' => (string) $row->id,
            'version' => (int) $row->version,
            'standard_document' => $row->standard_document,
        ];
    }

    public function attemptsForRegistration(string $registrationId): array
    {
        return DB::table('tender_prequalification_attempts as attempt')
            ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('attempt.registration_id', $registrationId)
            ->orderBy('attempt.attempt_number')
            ->get([
                'attempt.id',
                'attempt.attempt_number',
                'attempt.status',
                'attempt.package_business_version',
                'attempt.requirements_version_id',
                'attempt.submitted_at',
                'decision.decision',
                'decision.reason',
                'decision.evaluated_at',
            ])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function submissionContextForUpdate(string $tenderId, string $companyId): ?array
    {
        $row = DB::table('tender_registrations as registration')
            ->join('tender_packages as package', 'package.id', '=', 'registration.tender_package_id')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)
            ->where('registration.company_id', $companyId)
            ->where('registration.state', 'registered')
            ->lockForUpdate()
            ->first([
                'registration.id as registration_id',
                'registration.company_id',
                'registration.project_id',
                'registration.business_version as registration_business_version',
                'registration.record_version as registration_record_version',
                'registration.state as registration_state',
                'package.id as tender_id',
                'package.owner_company_id',
                'package.state as package_state',
                'package.business_version as package_business_version',
                'package.record_version as package_record_version',
                'configuration.initial_deadline',
                'configuration.resubmission_deadline',
                'configuration.id as requirements_version_id',
                'configuration.resubmission_rule',
                'configuration.bid_bond_required',
                'configuration.required_evidence_kinds',
                'configuration.required_evidence_formats',
                'configuration.required_evidence_expiry',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function commandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_prequalification_commands')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function attemptForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_prequalification_attempts')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function lateAttemptForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_prequalification_late_attempts')->where('command_id', $commandId)->lockForUpdate()->first();

        return $row === null ? null : (array) $row;
    }

    public function attemptsForRegistrationForUpdate(string $registrationId): array
    {
        return DB::table('tender_prequalification_attempts as attempt')
            ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->where('attempt.registration_id', $registrationId)
            ->orderBy('attempt.attempt_number')
            ->lockForUpdate()
            ->get([
                'attempt.id',
                'attempt.attempt_number',
                'attempt.status',
                'attempt.package_business_version',
                'attempt.requirements_version_id',
                'attempt.submitted_at',
                'decision.decision',
            ])
            ->map(static fn (object $row): array => (array) $row)
            ->all();
    }

    public function evaluationCommandContextForUpdate(string $tenderId, string $attemptId): ?array
    {
        $row = DB::table('tender_packages as package')
            ->join('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->join('tender_prequalification_attempts as attempt', 'attempt.tender_package_id', '=', 'package.id')
            ->join('tender_registrations as registration', 'registration.id', '=', 'attempt.registration_id')
            ->where('package.id', $tenderId)
            ->where('package.state', 'published')
            ->where('attempt.id', $attemptId)
            ->where('attempt.status', 'submitted')
            ->where('registration.state', 'registered')
            ->lockForUpdate()
            ->first([
                'package.id as tender_id', 'package.project_id', 'package.work_field_id', 'package.owner_company_id',
                'package.business_version as package_business_version', 'package.record_version as package_record_version',
                'attempt.id as attempt_id', 'attempt.company_id', 'attempt.registration_id',
                'attempt.attempt_number', 'attempt.package_business_version as attempt_package_business_version',
                'attempt.requirements_version_id as attempt_requirements_version_id',
                'configuration.id as requirements_version_id',
                'attempt.registration_business_version', 'attempt.evidence_pins',
                'registration.record_version as registration_record_version',
                'registration.business_version as registration_business_version',
                'registration.state as registration_state',
                'registration.representative_customer_account_id',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function activeCriteriaStandardForUpdate(string $projectId, string $workFieldId, string $criteriaId, int $criteriaVersion): ?array
    {
        $row = DB::table('tender_project_field_criteria as assignment')
            ->join('tender_qualification_criteria_standards as standard', function ($join): void {
                $join->on('standard.id', '=', 'assignment.criteria_id')
                    ->on('standard.version', '=', 'assignment.criteria_version');
            })
            ->where('assignment.project_id', $projectId)
            ->where('assignment.work_field_id', $workFieldId)
            ->where('assignment.criteria_id', $criteriaId)
            ->where('assignment.criteria_version', $criteriaVersion)
            ->where('standard.active', true)
            ->lockForUpdate()
            ->first(['standard.id', 'standard.version']);

        return $row === null ? null : (array) $row;
    }

    public function decisionExistsForAttempt(string $attemptId): bool
    {
        return DB::table('tender_prequalification_decisions')->where('attempt_id', $attemptId)->exists();
    }

    public function decisionForCommandForUpdate(string $commandId): ?array
    {
        $row = DB::table('tender_prequalification_decisions as decision')
            ->join('tender_prequalification_attempts as attempt', 'attempt.id', '=', 'decision.attempt_id')
            ->where('decision.command_id', $commandId)
            ->lockForUpdate()
            ->first([
                'decision.id', 'decision.attempt_id', 'decision.requirements_version_id', 'decision.decision',
                'decision.reason', 'decision.evidence_refs', 'decision.evaluator_customer_account_id',
                'decision.command_fingerprint', 'attempt.registration_id', 'attempt.tender_package_id',
            ]);

        return $row === null ? null : (array) $row;
    }

    public function evaluationEventForDecisionForUpdate(string $decisionId, string $eventId): ?array
    {
        $row = DB::table('outbox_messages')
            ->where('event_id', $eventId)
            ->where('event_type', 'workflow.transition.committed')
            ->where('aggregate_type', 'tender.qualification')
            ->where('aggregate_id', $decisionId)
            ->lockForUpdate()
            ->first(['event_id', 'scope_company_id', 'scope_project_id', 'payload']);

        return $row === null ? null : (array) $row;
    }

    public function commitEvaluation(array $facts, array $evidenceRefs): array
    {
        $at = now();
        $decisionId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $result = ['outcome' => 'committed', 'result_id' => $decisionId, 'event_id' => $eventId];
        $record = [
            'recordType' => 'tender.qualification',
            'recordId' => $decisionId,
            'businessVersion' => $facts['package_business_version'],
        ];

        DB::table('tender_prequalification_decisions')->insert([
            'id' => $decisionId,
            'attempt_id' => $facts['attempt_id'],
            'criteria_id' => null,
            'criteria_version' => null,
            'requirements_version_id' => $facts['requirements_version_id'],
            'decision' => $facts['decision'],
            'score' => null,
            'evidence_refs' => json_encode($evidenceRefs, JSON_THROW_ON_ERROR),
            'reason' => $facts['reason'],
            'evaluator_customer_account_id' => $facts['actor_id'],
            'evaluated_at' => $at,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        DB::table('tender_registrations')->where('id', $facts['registration_id'])->update([
            'record_version' => $facts['registration_record_version'] + 1,
            'updated_at' => $at,
        ]);
        DB::table('tender_prequalification_commands')->insert([
            'command_id' => $facts['command_id'],
            'tender_package_id' => $facts['tender_id'],
            'registration_id' => $facts['registration_id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => 'evaluate',
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'tender.prequalification.evaluate',
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['owner_company_id'],
            'project_id' => $facts['project_id'],
            'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode([
                'record' => $record,
                'attemptId' => $facts['attempt_id'],
                'requirementsVersionId' => $facts['requirements_version_id'],
                'decision' => $facts['decision'],
                'reason' => $facts['reason'],
                'evidenceRefs' => $evidenceRefs,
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
            'scope' => ['projectId' => $facts['project_id'], 'companyId' => $facts['owner_company_id'], 'tenderId' => $facts['tender_id']],
            'occurredAt' => $at->toISOString(),
            'recordedAt' => $at->toISOString(),
            'attribution' => ['actorId' => $facts['actor_id'], 'organisationId' => $facts['owner_company_id'], 'roleReference' => $facts['role_reference']],
            'correlationId' => (string) Str::uuid(),
            'causationId' => $facts['command_id'],
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => 'tender.prequalification.evaluate',
                'result' => $record,
                'evidenceRefs' => $evidenceRefs,
                'decision' => $facts['decision'],
                'requirementsVersionId' => $facts['requirements_version_id'],
            ],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => 2,
            'aggregate_type' => $record['recordType'],
            'aggregate_id' => $decisionId,
            'scope_company_id' => $facts['owner_company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'available_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        if (is_string($facts['notification_recipient_account_id'] ?? null) && Str::isUuid($facts['notification_recipient_account_id'])) {
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => (string) Str::uuid(),
                'event_type' => 'communications.project-notification.requested',
                'schema_version' => 1,
                'aggregate_type' => $record['recordType'],
                'aggregate_id' => $decisionId,
                'scope_company_id' => $facts['owner_company_id'],
                'scope_project_id' => $facts['project_id'],
                'payload' => json_encode(['project_notification' => [
                    'project_id' => $facts['project_id'],
                    'recipient_account_id' => $facts['notification_recipient_account_id'],
                    'source_business_version' => $facts['package_business_version'],
                    'source_event_id' => $eventId,
                    'source_record_id' => $decisionId,
                    'source_type' => 'tender.prequalification.decision',
                ]], JSON_THROW_ON_ERROR),
                'occurred_at' => $at,
                'available_at' => $at,
                'created_at' => $at,
                'updated_at' => $at,
            ]);
        }

        return $result;
    }

    public function commitSubmission(array $facts, array $pins): array
    {
        $at = now();
        $attemptId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $attemptNumber = $facts['attempt_number'];
        $record = [
            'recordType' => 'tender.qualification-attempt',
            'recordId' => $attemptId,
            'businessVersion' => $facts['package_business_version'],
        ];
        $result = [
            'outcome' => 'committed',
            'result_id' => $attemptId,
            'event_id' => $eventId,
        ];

        DB::table('tender_prequalification_attempts')->insert([
            'id' => $attemptId,
            'tender_package_id' => $facts['tender_id'],
            'registration_id' => $facts['registration_id'],
            'company_id' => $facts['company_id'],
            'attempt_number' => $attemptNumber,
            'status' => 'submitted',
            'package_business_version' => $facts['package_business_version'],
            'requirements_version_id' => $facts['requirements_version_id'],
            'registration_business_version' => $facts['registration_business_version'],
            'submitted_by_customer_account_id' => $facts['actor_id'],
            'evidence_pins' => json_encode($pins, JSON_THROW_ON_ERROR),
            'submitted_at' => $at,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        foreach ($pins as $pin) {
            DB::table('tender_prequalification_attempt_evidence')->insert([
                'id' => (string) Str::uuid(),
                'attempt_id' => $attemptId,
                'file_version_id' => $pin['fileVersionId'],
                'evidence_kind' => $pin['evidenceKind'],
                'evidence_ref' => json_encode($pin['evidenceRef'], JSON_THROW_ON_ERROR),
                'created_at' => $at,
            ]);
        }
        DB::table('tender_registrations')->where('id', $facts['registration_id'])->update([
            'record_version' => $facts['registration_record_version'] + 1,
            'updated_at' => $at,
        ]);
        DB::table('tender_prequalification_commands')->insert([
            'command_id' => $facts['command_id'],
            'tender_package_id' => $facts['tender_id'],
            'registration_id' => $facts['registration_id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => 'submit',
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
        $this->auditAndPublish($facts, $eventId, 'tender.prequalification.submit', $attemptId, $record, $pins, $at);

        return $result;
    }

    public function recordLateSubmission(array $facts): array
    {
        $at = now();
        $lateId = (string) Str::uuid();
        $eventId = (string) Str::uuid();
        $result = [
            'outcome' => 'committed',
            'result_id' => $lateId,
            'event_id' => $eventId,
        ];
        $reason = 'The configured prequalification submission window had closed.';

        DB::table('tender_prequalification_late_attempts')->insert([
            'id' => $lateId,
            'tender_package_id' => $facts['tender_id'],
            'registration_id' => $facts['registration_id'],
            'company_id' => $facts['company_id'],
            'attempted_by_customer_account_id' => $facts['actor_id'],
            'requested_file_version_ids' => json_encode($facts['file_version_ids'], JSON_THROW_ON_ERROR),
            'attempted_at' => $at,
            'reason' => $reason,
            'command_id' => $facts['command_id'],
            'command_fingerprint' => $facts['fingerprint'],
            'created_at' => $at,
            'updated_at' => $at,
        ]);
        DB::table('tender_prequalification_commands')->insert([
            'command_id' => $facts['command_id'],
            'tender_package_id' => $facts['tender_id'],
            'registration_id' => $facts['registration_id'],
            'project_id' => $facts['project_id'],
            'actor_customer_account_id' => $facts['actor_id'],
            'command_type' => 'late-submit',
            'command_fingerprint' => $facts['fingerprint'],
            'result' => json_encode($result, JSON_THROW_ON_ERROR),
            'created_at' => $at,
        ]);
        $this->auditAndPublish($facts, $eventId, 'tender.prequalification.submit-late', $lateId, [
            'recordType' => 'tender.qualification-attempt',
            'recordId' => $lateId,
            'businessVersion' => $facts['package_business_version'],
        ], [], $at, ['reason' => $reason, 'fileVersionIds' => $facts['file_version_ids']]);

        return $result;
    }

    /**
     * @param  array<string,mixed>  $facts
     * @param  array<string,mixed>  $record
     * @param  list<array<string,mixed>>  $pins
     * @param  array<string,mixed>  $extra
     */
    private function auditAndPublish(array $facts, string $eventId, string $action, string $aggregateId, array $record, array $pins, mixed $at, array $extra = []): void
    {
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $facts['actor_id'],
            'company_id' => $facts['company_id'],
            'project_id' => $facts['project_id'],
            'tender_package_id' => $facts['tender_id'],
            'metadata' => json_encode(['registrationId' => $facts['registration_id'], 'record' => $record, ...$extra], JSON_THROW_ON_ERROR),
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
            'payload' => [
                'kind' => 'workflow-transition',
                'transition' => $action,
                'result' => $record,
                'evidenceRefs' => array_column($pins, 'evidenceRef'),
                ...$extra,
            ],
        ];
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(),
            'event_id' => $eventId,
            'event_type' => $event['eventType'],
            'schema_version' => 2,
            'aggregate_type' => $record['recordType'],
            'aggregate_id' => $aggregateId,
            'scope_company_id' => $facts['company_id'],
            'scope_project_id' => $facts['project_id'],
            'payload' => json_encode($event, JSON_THROW_ON_ERROR),
            'occurred_at' => $at,
            'created_at' => $at,
            'updated_at' => $at,
        ]);
    }
}
