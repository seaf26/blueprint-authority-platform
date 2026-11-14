<?php

namespace Tests\Feature\Penalties;

use App\Models\User;
use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\Penalties\Services\RecordShopDrawingPenaltyCandidateSource;
use App\Modules\Projects\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class RecordShopDrawingPenaltyCandidateSourceTest extends TestCase
{
    use RefreshDatabase;

    private const OWNER = '123e4567-e89b-42d3-a456-426614174310';

    private const CONTRACTOR = '123e4567-e89b-42d3-a456-426614174304';

    private const CONSULTANT = '123e4567-e89b-42d3-a456-426614174311';

    private const CONTRACTOR_ACCOUNT = '123e4567-e89b-42d3-a456-426614174312';

    private const REVIEWER_ACCOUNT = '123e4567-e89b-42d3-a456-426614174313';

    private const PROJECT = '123e4567-e89b-42d3-a456-426614174302';

    private const CONTRACT = '123e4567-e89b-42d3-a456-426614174303';

    private const APPOINTMENT = '123e4567-e89b-42d3-a456-426614174314';

    private const SERIES = '123e4567-e89b-42d3-a456-426614174307';

    private const REVIEW = '123e4567-e89b-42d3-a456-426614174301';

    private const REVIEW_COMMAND = '123e4567-e89b-42d3-a456-426614174308';

    private const DRAWING = '123e4567-e89b-42d3-a456-426614174306';

    private const DECIDED_AT = '2026-11-11 13:00:00';

    protected function setUp(): void
    {
        parent::setUp();

        $user = User::factory()->create();
        Company::query()->create(['id' => self::OWNER, 'label' => 'Synthetic owner', 'company_types' => ['Client'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONTRACTOR, 'label' => 'Synthetic contractor', 'company_types' => ['Contractor'], 'status' => 'active', 'record_version' => 1]);
        Company::query()->create(['id' => self::CONSULTANT, 'label' => 'Synthetic consultant', 'company_types' => ['Consultant'], 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::CONTRACTOR_ACCOUNT, 'company_id' => self::CONTRACTOR, 'label' => 'Synthetic contractor account', 'status' => 'active', 'record_version' => 1]);
        CustomerAccount::query()->create(['id' => self::REVIEWER_ACCOUNT, 'company_id' => self::CONSULTANT, 'label' => 'Synthetic reviewer account', 'status' => 'active', 'record_version' => 1]);
        Project::query()->create([
            'id' => self::PROJECT, 'label' => 'Synthetic drawing review project', 'owner_company_id' => self::OWNER,
            'creator_customer_user_id' => $user->id, 'status' => 'active', 'record_version' => 1,
            'business_revision' => 1, 'settings_version' => 1, 'timezone' => 'UTC', 'currency' => 'EGP',
            'settings_source_refs' => ['fixture:drawing-review-source:v1'],
        ]);
        DB::table('contracts')->insert([
            'id' => self::CONTRACT, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER,
            'awarded_company_id' => self::CONTRACTOR, 'tender_package_id' => '123e4567-e89b-42d3-a456-426614174315',
            'tender_business_version' => 1, 'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => '123e4567-e89b-42d3-a456-426614174316', 'businessVersion' => 1], JSON_THROW_ON_ERROR),
            'terms_file_version_id' => '123e4567-e89b-42d3-a456-426614174317', 'state' => 'Active',
            'programme_status' => 'BaselineLocked', 'site_activation' => 'Available', 'business_version' => 1,
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('execution_appointments')->insert([
            'id' => self::APPOINTMENT, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
            'company_id' => self::CONSULTANT, 'effective_from' => '2026-11-01 00:00:00',
            'effective_until' => '2026-12-01 00:00:00', 'status' => 'active', 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);

        $reviewIds = [
            '123e4567-e89b-42d3-a456-426614174320',
            '123e4567-e89b-42d3-a456-426614174321',
            self::REVIEW,
        ];
        $drawingIds = [
            '123e4567-e89b-42d3-a456-426614174322',
            '123e4567-e89b-42d3-a456-426614174323',
            self::DRAWING,
        ];
        $commandIds = [
            '123e4567-e89b-42d3-a456-426614174340',
            '123e4567-e89b-42d3-a456-426614174341',
            self::REVIEW_COMMAND,
        ];
        foreach ($reviewIds as $index => $reviewId) {
            $revision = $index + 1;
            $drawingId = $drawingIds[$index];
            $parentReviewId = $index === 0 ? null : $reviewIds[$index - 1];
            $submittedAt = ['2026-11-11 08:00:00', '2026-11-11 10:00:00', '2026-11-11 12:00:00'][$index];
            $decidedAt = ['2026-11-11 09:00:00', '2026-11-11 11:00:00', self::DECIDED_AT][$index];
            DB::table('site_contractor_drawings')->insert([
                'id' => $drawingId, 'project_id' => self::PROJECT, 'contract_id' => self::CONTRACT,
                'contract_business_version' => 1, 'contractor_company_id' => self::CONTRACTOR,
                'design_drawing_id' => '123e4567-e89b-42d3-a456-426614174330',
                'design_revision_id' => '123e4567-e89b-42d3-a456-426614174331',
                'design_revision_business_version' => 1, 'design_file_version_id' => '123e4567-e89b-42d3-a456-426614174332',
                'file_version_id' => '123e4567-e89b-42d3-a456-426614174333', 'evidence_ref' => '[]',
                'discipline' => 'Structural', 'drawing_number' => 'SD-01', 'title' => 'Synthetic drawing revision '.$revision,
                'status' => 'rejected', 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
                'reviewed_by_customer_account_id' => self::REVIEWER_ACCOUNT, 'review_reason' => 'Does not match the approved detail.',
                'submitted_at' => $submittedAt, 'reviewed_at' => $decidedAt,
                'business_version' => 2, 'record_version' => 2, 'parent_review_id' => $parentReviewId,
                'series_id' => self::SERIES, 'series_revision' => $revision,
                'created_at' => now(), 'updated_at' => now(),
            ]);
            DB::table('site_contractor_drawing_reviews')->insert([
                'id' => $reviewId, 'drawing_id' => $drawingId, 'project_id' => self::PROJECT,
                'contract_id' => self::CONTRACT, 'contract_business_version' => 1,
                'series_id' => self::SERIES, 'series_revision' => $revision, 'submitted_business_version' => 1,
                'decision' => 'rejected', 'reason' => 'Does not match the approved detail.',
                'reviewer_customer_account_id' => self::REVIEWER_ACCOUNT, 'consultant_company_id' => self::CONSULTANT,
                'execution_appointment_id' => self::APPOINTMENT, 'decided_at' => $decidedAt,
                'business_version' => 1, 'created_at' => $decidedAt,
            ]);
            DB::table('site_contractor_drawing_commands')->insert([
                'command_id' => $commandIds[$index], 'drawing_id' => $drawingId, 'project_id' => self::PROJECT,
                'actor_customer_account_id' => self::REVIEWER_ACCOUNT, 'command_type' => 'site.drawing.review',
                'command_fingerprint' => str_repeat(chr(97 + $index), 64),
                'result' => json_encode([
                    'result_id' => $drawingId,
                    'record_ref' => ['recordType' => 'shop-drawing', 'recordId' => $drawingId, 'businessVersion' => 2],
                    'decision_ref' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1],
                ], JSON_THROW_ON_ERROR),
                'created_at' => $decidedAt,
            ]);
        }
    }

    public function test_it_records_only_third_and_later_negative_review_sources_once(): void
    {
        $consumer = app(RecordShopDrawingPenaltyCandidateSource::class);
        $event = $this->event();

        self::assertTrue($consumer->supports($event));
        $consumer->consume($event);
        $consumer->consume($event);

        self::assertDatabaseCount('penalty_shop_drawing_candidate_sources', 1);
        self::assertDatabaseHas('penalty_shop_drawing_candidate_sources', [
            'source_event_id' => $event->eventId,
            'project_id' => $event->payload['scope']['projectId'],
            'contract_id' => $event->payload['scope']['contractId'],
            'review_record_id' => $event->aggregateId,
            'drawing_record_id' => $event->payload['payload']['drawingRef']['recordId'],
            'rejection_number' => 3,
            'decision' => 'rejected',
        ]);
        foreach (['amount', 'currency', 'formula', 'liability_status', 'payment_status', 'deduction_status'] as $column) {
            self::assertFalse(Schema::hasColumn('penalty_shop_drawing_candidate_sources', $column));
        }
    }

    public function test_it_rejects_non_candidate_or_malformed_review_events(): void
    {
        $event = $this->event();
        $payload = $event->payload;
        $payload['payload']['rejectionNumber'] = 2;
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
        app(RecordShopDrawingPenaltyCandidateSource::class)->consume($malformed);
    }

    public function test_it_rejects_invalid_company_scope_and_unbound_occurrence_time(): void
    {
        foreach ([
            static function (array &$payload): void {
                $payload['scope']['companyId'] = null;
            },
            static function (array &$payload): void {
                $payload['occurredAt'] = '2026-11-11T10:01:00+00:00';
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
                app(RecordShopDrawingPenaltyCandidateSource::class)->consume($malformed);
                self::fail('Malformed shop-drawing source event was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_shop_drawing_candidate_sources', 0);
            }
        }
    }

    public function test_it_rejects_review_events_that_disagree_with_the_site_history(): void
    {
        foreach ([
            static function (array &$payload): void {
                $payload['payload']['rejectionNumber'] = 4;
            },
            static function (array &$payload): void {
                $payload['payload']['reason'] = 'Different review reason.';
            },
            static function (array &$payload): void {
                $payload['payload']['drawingRef']['businessVersion'] = 2;
            },
            static function (array &$payload): void {
                $payload['causationId'] = '123e4567-e89b-42d3-a456-426614174399';
            },
            static function (array &$payload): void {
                $payload['payload']['reviewRef']['businessVersion'] = 2;
                $payload['source']['businessVersion'] = 2;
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
                app(RecordShopDrawingPenaltyCandidateSource::class)->consume($mismatched);
                self::fail('A review event that disagreed with exact Site history was accepted.');
            } catch (\UnexpectedValueException) {
                self::assertDatabaseCount('penalty_shop_drawing_candidate_sources', 0);
            }
        }
    }

    public function test_it_rejects_a_disconnected_drawing_revision_chain(): void
    {
        DB::table('site_contractor_drawings')
            ->where('id', '123e4567-e89b-42d3-a456-426614174323')
            ->update(['parent_review_id' => self::REVIEW]);

        $this->expectException(\UnexpectedValueException::class);
        app(RecordShopDrawingPenaltyCandidateSource::class)->consume($this->event());
    }

    public function test_it_rejects_a_revision_chain_without_prior_review_command_receipts(): void
    {
        DB::table('site_contractor_drawing_commands')
            ->where('command_id', '123e4567-e89b-42d3-a456-426614174340')
            ->delete();

        $this->expectException(\UnexpectedValueException::class);
        app(RecordShopDrawingPenaltyCandidateSource::class)->consume($this->event());
    }

    public function test_it_rejects_a_revision_whose_drawing_and_review_name_different_reviewers(): void
    {
        DB::table('site_contractor_drawings')
            ->where('id', '123e4567-e89b-42d3-a456-426614174323')
            ->update(['reviewed_by_customer_account_id' => self::CONTRACTOR_ACCOUNT]);

        $this->expectException(\UnexpectedValueException::class);
        app(RecordShopDrawingPenaltyCandidateSource::class)->consume($this->event());
    }

    public function test_it_rejects_the_same_event_id_with_changed_review_facts(): void
    {
        $consumer = app(RecordShopDrawingPenaltyCandidateSource::class);
        $event = $this->event();
        $consumer->consume($event);

        $payload = $event->payload;
        $payload['payload']['reason'] = 'Changed source fact.';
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
        $reviewId = self::REVIEW;
        $projectId = self::PROJECT;
        $contractId = self::CONTRACT;
        $companyId = self::CONSULTANT;
        $occurredAt = '2026-11-11T13:00:00+00:00';

        return new WorkflowOutboxMessagePublished(
            eventId: '123e4567-e89b-42d3-a456-426614174305',
            eventType: 'site.drawing.negative-review-candidate.recorded',
            schemaVersion: 1,
            aggregateType: 'site.contractor-drawing-review',
            aggregateId: $reviewId,
            scopeCompanyId: $companyId,
            scopeProjectId: $projectId,
            payload: [
                'eventId' => '123e4567-e89b-42d3-a456-426614174305',
                'eventType' => 'site.drawing.negative-review-candidate.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'site-contract', 'version' => '1.0.0'],
                'source' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1],
                'scope' => ['projectId' => $projectId, 'companyId' => $companyId, 'contractId' => $contractId],
                'occurredAt' => $occurredAt,
                'recordedAt' => $occurredAt,
                'causationId' => self::REVIEW_COMMAND,
                'payload' => [
                    'kind' => 'shop-drawing-negative-review-candidate',
                    'reviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $reviewId, 'businessVersion' => 1],
                    'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => self::DRAWING, 'businessVersion' => 1],
                    'seriesId' => self::SERIES,
                    'seriesRevision' => 3,
                    'contractBusinessVersion' => 1,
                    'rejectionNumber' => 3,
                    'decision' => 'rejected',
                    'reason' => 'Does not match the approved detail.',
                    'decidedAt' => $occurredAt,
                ],
            ],
            occurredAt: $occurredAt,
            attempt: 1,
        );
    }
}
