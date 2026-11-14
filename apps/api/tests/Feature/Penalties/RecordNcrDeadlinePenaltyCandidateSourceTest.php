<?php

namespace Tests\Feature\Penalties;

use App\Models\User;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Penalties\Services\RecordNcrDeadlinePenaltyCandidateSource;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordNcrDeadlinePenaltyCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '123e4567-e89b-42d3-a456-426614174410';

    private const CONTRACTOR = '123e4567-e89b-42d3-a456-426614174405';

    private const ACCOUNT = '123e4567-e89b-42d3-a456-426614174411';

    private const PROJECT = '123e4567-e89b-42d3-a456-426614174403';

    private const CONTRACT = '123e4567-e89b-42d3-a456-426614174404';

    private const NCR = '123e4567-e89b-42d3-a456-426614174401';

    private const REVISION = '123e4567-e89b-42d3-a456-426614174402';

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic contractor account', 'status' => 'active', 'record_version' => 1]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic NCR deadline project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'UTC', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:ncr-deadline-source:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '123e4567-e89b-42d3-a456-426614174412',
            'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '123e4567-e89b-42d3-a456-426614174413', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '123e4567-e89b-42d3-a456-426614174414', 'state' => 'Active',
            'programme_status' => 'BaselineLocked', 'site_activation' => 'Available', 'business_version' => 1,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('site_manual_ncrs')->insert([
            'id' => self::NCR, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'contract_business_version' => 1, 'discipline' => 'Structural', 'location' => 'A1',
            'description' => 'Synthetic manual NCR', 'severity' => 'major', 'required_corrective_action' => 'Repair and submit evidence.',
            'deadline_at' => '2026-11-10 10:00:00', 'evidence_refs' => '[]', 'origin' => 'manual', 'state' => 'open',
            'issued_by_customer_account_id' => self::ACCOUNT, 'issuer_company_id' => self::CONTRACTOR,
            'issued_at' => '2026-11-01 10:00:00', 'business_version' => 1,
            'created_at' => '2026-11-01 10:00:00', 'updated_at' => '2026-11-01 10:00:00',
        ]);
        DB::table('site_manual_ncr_deadline_revisions')->insert([
            'id' => self::REVISION, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'ncr_id' => self::NCR, 'contract_business_version' => 1, 'business_version' => 2,
            'previous_deadline_at' => '2026-11-10 10:00:00', 'revised_deadline_at' => '2026-11-10 12:00:00',
            'reason' => 'Synthetic extension', 'authority_role' => 'resident-engineer',
            'decided_by_customer_account_id' => self::ACCOUNT, 'decided_by_company_id' => self::CONTRACTOR,
            'decided_at' => '2026-11-09 10:00:00', 'created_at' => '2026-11-09 10:00:00',
        ]);
    }

    public function test_it_records_an_overdue_manual_ncr_deadline_source_once_without_financial_state(): void
    {
        $consumer = app(RecordNcrDeadlinePenaltyCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_ncr_deadline_candidate_sources', 1);
        self::assertDatabaseHas('penalty_ncr_deadline_candidate_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'contract_id' => $event->payload['scope']['contractId'],
            'ncr_record_id' => $event->aggregateId,
            'deadline_record_type' => 'ncr-deadline-revision',
            'deadline_record_id' => $event->payload['payload']['deadlineRef']['recordId'],
            'deadline_business_version' => 2,
            'severity' => 'major',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_ncr_deadline_candidate_sources', $column));
        }
    }

    public function test_it_accepts_the_issued_ncr_version_after_a_response_advances_the_mutable_version(): void
    {
        DB::table('site_manual_ncrs')->where('id', self::NCR)->update(['business_version' => 2, 'updated_at' => now()]);

        app(RecordNcrDeadlinePenaltyCandidateSource::class)->consume($this->event());

        self::assertDatabaseCount('penalty_ncr_deadline_candidate_sources', 1);
        self::assertDatabaseHas('penalty_ncr_deadline_candidate_sources', [
            'ncr_record_id' => self::NCR,
            'ncr_business_version' => 1,
            'deadline_record_id' => self::REVISION,
            'deadline_business_version' => 2,
        ]);
    }

    public function test_it_rejects_a_deadline_that_was_not_overdue_at_detection(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['payload']['effectiveDeadlineAt'] = '2026-11-11T11:00:00+00:00';
        $malformed = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $payload,
            occurredAt: $event->occurredAt,
            attempt: 1,
        );

        $this->expectException(\UnexpectedValueException::class);
        app(RecordNcrDeadlinePenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_deadline_envelopes_that_do_not_match_site_source_records(): void
    {
        foreach ([
            static function (array &$payload): void {
                $payload['payload']['severity'] = 'critical';
            },
            static function (array &$payload): void {
                $payload['scope']['contractId'] = '123e4567-e89b-42d3-a456-426614174499';
            },
            static function (array &$payload): void {
                $payload['scope']['companyId'] = '123e4567-e89b-42d3-a456-426614174499';
            },
            static function (array &$payload): void {
                $payload['payload']['contractBusinessVersion'] = 2;
            },
            static function (array &$payload): void {
                $payload['payload']['ncrRef']['businessVersion'] = 2;
            },
            static function (array &$payload): void {
                $payload['payload']['originalDeadlineAt'] = '2026-11-09T10:00:00+00:00';
            },
            static function (array &$payload): void {
                $payload['payload']['effectiveDeadlineAt'] = '2026-11-10T11:00:00+00:00';
            },
            static function (array &$payload): void {
                $payload['source']['businessVersion'] = 3;
                $payload['payload']['deadlineRef']['businessVersion'] = 3;
            },
        ] as $mutate) {
            $event = $this->event();
            $payload = $event->payload;
            $mutate($payload);
            $mismatched = new WorkflowOutboxMessagePublished(
                eventId: $event->eventId,
                eventType: $event->eventType,
                schemaVersion: $event->schemaVersion,
                aggregateType: $event->aggregateType,
                aggregateId: $event->aggregateId,
                scopeCompanyId: $event->scopeCompanyId,
                scopeProjectId: $event->scopeProjectId,
                payload: $payload,
                occurredAt: $event->occurredAt,
                attempt: 1,
            );

            try {
                app(RecordNcrDeadlinePenaltyCandidateSource::class)->consume($mismatched);
                self::fail('A deadline event that disagreed with the exact Site record was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_ncr_deadline_candidate_sources', 0);
            }
        }
    }

    public function test_it_rejects_same_event_id_replayed_with_changed_facts(): void
    {
        $consumer = app(RecordNcrDeadlinePenaltyCandidateSource::class);
        $event = $this->event();
        $consumer->consume($event);
        $payload = $event->payload;
        $payload['payload']['severity'] = 'critical';
        $replay = new WorkflowOutboxMessagePublished(
            eventId: $event->eventId,
            eventType: $event->eventType,
            schemaVersion: $event->schemaVersion,
            aggregateType: $event->aggregateType,
            aggregateId: $event->aggregateId,
            scopeCompanyId: $event->scopeCompanyId,
            scopeProjectId: $event->scopeProjectId,
            payload: $payload,
            occurredAt: $event->occurredAt,
            attempt: 2,
        );

        $this->expectException(\UnexpectedValueException::class);
        $consumer->consume($replay);
    }

    private function event(): WorkflowOutboxMessagePublished
    {
        $ncrId = '123e4567-e89b-42d3-a456-426614174401';
        $revisionId = '123e4567-e89b-42d3-a456-426614174402';
        $projectId = '123e4567-e89b-42d3-a456-426614174403';
        $contractId = '123e4567-e89b-42d3-a456-426614174404';
        $companyId = '123e4567-e89b-42d3-a456-426614174405';
        $detectedAt = '2026-11-11T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174406',
            eventType: 'site.ncr.response-deadline-candidate.recorded',
            schemaVersion: 1,
            aggregateType: 'site.manual-ncr-deadline',
            aggregateId: $ncrId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => '123e4567-e89b-42d3-a456-426614174406',
                'eventType' => 'site.ncr.response-deadline-candidate.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'source' => ['recordType' => 'ncr-deadline-revision', 'recordId' => $revisionId, 'businessVersion' => 2],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $detectedAt,
                'recordedAt' => $detectedAt,
                'payload' => [
                    'kind' => 'manual-ncr-response-deadline-candidate',
                    'ncrRef' => ['recordType' => 'ncr', 'recordId' => $ncrId, 'businessVersion' => 1],
                    'deadlineRef' => ['recordType' => 'ncr-deadline-revision', 'recordId' => $revisionId, 'businessVersion' => 2],
                    'contractBusinessVersion' => 1,
                    'origin' => 'manual',
                    'severity' => 'major',
                    'originalDeadlineAt' => '2026-11-10T10:00:00+00:00',
                    'effectiveDeadlineAt' => '2026-11-10T12:00:00+00:00',
                    'overdueDetectedAt' => $detectedAt,
                ],
            ],
            occurredAt: $detectedAt,
            attempt: 1,
        );
    }
}
