<?php

namespace Tests\Feature\Penalties;

use App\Models\User;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Penalties\Services\RecordMilestoneDateVarianceCandidateSource;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordMilestoneDateVarianceCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '123e4567-e89b-42d3-a456-426614174510';

    private const CONTRACTOR = '123e4567-e89b-42d3-a456-426614174511';

    private const PROJECT = '123e4567-e89b-42d3-a456-426614174504';

    private const CONTRACT = '123e4567-e89b-42d3-a456-426614174506';

    private const ACCOUNT = '123e4567-e89b-42d3-a456-426614174512';

    private const PROGRAMME = '123e4567-e89b-42d3-a456-426614174503';

    private const REVISION = '123e4567-e89b-42d3-a456-426614174513';

    private const REPORT = '123e4567-e89b-42d3-a456-426614174502';

    private const REPORT_EVENT = '123e4567-e89b-42d3-a456-426614174507';

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic contractor account', 'status' => 'active', 'record_version' => 1]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic milestone project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'UTC', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:milestone-source:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '123e4567-e89b-42d3-a456-426614174514',
            'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '123e4567-e89b-42d3-a456-426614174515', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '123e4567-e89b-42d3-a456-426614174516', 'state' => 'Active',
            'programme_status' => 'BaselineLocked', 'site_activation' => 'Available', 'business_version' => 1,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('contract_programme_revisions')->insert([
            'id' => self::REVISION, 'programme_id' => self::PROGRAMME, 'contract_id' => self::CONTRACT,
            'project_id' => self::PROJECT, 'awarded_company_id' => self::CONTRACTOR,
            'contract_business_version' => 1, 'business_version' => 1, 'record_version' => 1,
            'status' => 'Approved', 'source_file_version_id' => null,
            'activities' => json_encode([['activity_id' => 'A-1', 'milestone_ref' => 'Synthetic milestone A-1', 'planned_end' => '2026-11-02']], JSON_THROW_ON_ERROR),
            'planned_completion_date' => '2026-12-01', 'created_by_customer_account_id' => self::ACCOUNT,
            'submitted_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('contract_weekly_progress_reports')->insert([
            'id' => self::REPORT, 'contract_id' => self::CONTRACT, 'project_id' => self::PROJECT,
            'awarded_company_id' => self::CONTRACTOR, 'baseline_programme_id' => self::PROGRAMME,
            'baseline_business_version' => 1, 'week_ending' => '2026-11-15',
            'actuals' => json_encode([['activity_id' => 'A-1', 'actual_end' => '2026-11-05']], JSON_THROW_ON_ERROR),
            'correction_of_report_id' => null, 'correction_reason' => null,
            'submitted_by_customer_account_id' => self::ACCOUNT, 'recorded_at' => '2026-11-15 10:00:00',
            'event_id' => self::REPORT_EVENT,
        ]);
    }

    public function test_it_records_an_explicit_late_milestone_report_once_without_financial_state(): void
    {
        $consumer = app(RecordMilestoneDateVarianceCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_milestone_date_variance_sources', 1);
        self::assertDatabaseHas('penalty_milestone_date_variance_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'company_id' => $event->scopeCompanyId,
            'contract_id' => $event->payload['scope']['contractId'],
            'report_record_id' => $event->aggregateId,
            'programme_record_id' => $event->payload['payload']['programmeRef']['recordId'],
            'milestone_ref' => 'Synthetic milestone A-1',
            'planned_end' => '2026-11-02',
            'reported_actual_end' => '2026-11-05',
            'week_ending' => '2026-11-15',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_milestone_date_variance_sources', $column));
        }
    }

    public function test_it_rejects_non_variance_and_unbound_or_future_reported_dates(): void
    {
        foreach ([
            static function (array &$envelope): void {
                $envelope['payload']['reportedActualEnd'] = '2026-11-02';
            },
            static function (array &$envelope): void {
                $envelope['payload']['reportedActualEnd'] = '2026-11-16';
            },
            static function (array &$envelope): void {
                $envelope['source']['recordId'] = '123e4567-e89b-42d3-a456-426614174299';
            },
            static function (array &$envelope): void {
                $envelope['causationId'] = '123e4567-e89b-42d3-a456-426614174299';
            },
            static function (array &$envelope): void {
                $envelope['scope']['contractId'] = '123e4567-e89b-42d3-a456-426614174299';
            },
            static function (array &$envelope): void {
                $envelope['payload']['reportedActualEnd'] = '2026-11-06';
            },
            static function (array &$envelope): void {
                $envelope['source']['businessVersion'] = 2;
                $envelope['payload']['reportRef']['businessVersion'] = 2;
            },
            static function (array &$envelope): void {
                $envelope['payload']['amount'] = 100;
            },
        ] as $mutate) {
            $event = $this->event();
            $payload = $event->payload;
            $mutate($payload);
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

            try {
                app(RecordMilestoneDateVarianceCandidateSource::class)->consume($malformed);
                self::fail('Malformed milestone date variance event was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_milestone_date_variance_sources', 0);
            }
        }
    }

    private function event(): WorkflowOutboxMessagePublished
    {
        $eventId = '123e4567-e89b-42d3-a456-426614174501';
        $reportId = self::REPORT;
        $programmeId = '123e4567-e89b-42d3-a456-426614174503';
        $projectId = '123e4567-e89b-42d3-a456-426614174504';
        $companyId = self::CONTRACTOR;
        $contractId = '123e4567-e89b-42d3-a456-426614174506';
        $occurredAt = '2026-11-15T10:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: $eventId,
            eventType: 'contracts.programme.milestone-date-variance.recorded',
            schemaVersion: 1,
            aggregateType: 'contract.programme-milestone-variance',
            aggregateId: $reportId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => $eventId,
                'eventType' => 'contracts.programme.milestone-date-variance.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'contracts', 'version' => '1.0.0'],
                'source' => ['recordType' => 'contract-weekly-progress-report', 'recordId' => $reportId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $occurredAt,
                'recordedAt' => $occurredAt,
                'causationId' => self::REPORT_EVENT,
                'payload' => [
                    'kind' => 'reported-milestone-date-variance-source',
                    'programmeRef' => ['recordType' => 'contract-programme', 'recordId' => $programmeId, 'businessVersion' => 1],
                    'reportRef' => ['recordType' => 'contract-weekly-progress-report', 'recordId' => $reportId, 'businessVersion' => 1],
                    'activityId' => 'A-1',
                    'milestoneRef' => 'Synthetic milestone A-1',
                    'plannedEnd' => '2026-11-02',
                    'reportedActualEnd' => '2026-11-05',
                    'weekEnding' => '2026-11-15',
                    'correctionOfReportId' => null,
                ],
            ],
            occurredAt: $occurredAt,
            attempt: 1,
        );
    }
}
