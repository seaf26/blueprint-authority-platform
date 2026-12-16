<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\AcceptedLetterOfAwardReference;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Contract-owned programme revisions and weekly actuals. No commercial totals are derived here. */
final readonly class ContractProgrammeWorkflow
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ProjectNotifications $projectNotifications,
    ) {}

    /** @return array<string,mixed> */
    public function read(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $contract = DB::table('contracts')->where('id', $contractId)->first();
        if ($contract === null) {
            return ['status' => 'inaccessible'];
        }
        $roles = [];
        if ($actor->company_id === $contract->awarded_company_id) {
            $roles = [...$roles, ...$this->roles($actor->id, $actor->company_id, $contract, 'contract.programme.read', AppointmentRequirement::None, ['contractor-site-manager'])];
        }
        if ($actor->company_id === $contract->owner_company_id) {
            $roles = [...$roles, ...$this->roles($actor->id, $actor->company_id, $contract, 'contract.programme.read', AppointmentRequirement::None, ['owner-project-manager'])];
            // The owner CEO may look at the programme (owner decision 16 Dec); no capability below is given to this role.
            $roles = [...$roles, ...$this->roles($actor->id, $actor->company_id, $contract, 'contract.read', AppointmentRequirement::None, ['owner-ceo'])];
        }
        if (! in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true)) {
            $roles = [...$roles, ...$this->roles($actor->id, $actor->company_id, $contract, 'contract.programme.read', AppointmentRequirement::Execution, ['execution-resident-engineer', 'execution-scheduler'])];
        }
        if ($roles === []) {
            return ['status' => 'denied'];
        }
        $programmeRef = $this->decode($contract->approved_programme_ref);
        $revisions = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->orderBy('programme_id')->orderBy('business_version')->get();
        $reviews = DB::table('contract_programme_reviews')->where('contract_id', $contractId)->orderBy('recorded_at')->get();
        $reports = DB::table('contract_weekly_progress_reports')->where('contract_id', $contractId)->orderBy('recorded_at')->get();
        $canCompareProgress = count(array_intersect($roles, ['owner-ceo', 'owner-project-manager', 'execution-resident-engineer', 'execution-scheduler'])) > 0;
        $baselineRevision = $programmeRef === null ? null : $revisions->first(fn (object $row): bool => $row->programme_id === ($programmeRef['recordId'] ?? $programmeRef['record_id'] ?? null)
            && (int) $row->business_version === (int) ($programmeRef['businessVersion'] ?? $programmeRef['business_version'] ?? 0)
        );
        $baselineActivities = $baselineRevision === null ? [] : json_decode($baselineRevision->activities, true, 512, JSON_THROW_ON_ERROR);
        $weeklyReports = $reports->map(function (object $row) use ($canCompareProgress, $baselineActivities): array {
            $report = $this->report($row);
            if ($canCompareProgress) {
                $report['schedule_comparison'] = $this->scheduleComparison($report, $baselineActivities);
            }

            return $report;
        })->all();

        return ['status' => 'ready', 'data' => [
            'contract_id' => $contractId,
            'contract_business_version' => (int) $contract->business_version,
            'contract_record_version' => (int) $contract->record_version,
            'programme_status' => $contract->programme_status,
            'capabilities' => ['can_submit' => in_array('contractor-site-manager', $roles, true), 'can_review' => count(array_intersect($roles, ['execution-scheduler', 'execution-resident-engineer'])) > 0, 'can_override_date' => in_array('execution-resident-engineer', $roles, true), 'can_report' => in_array('contractor-site-manager', $roles, true) && $contract->programme_status === 'BaselineLocked'],
            'completion_date' => $contract->completion_date,
            'completion_date_source_ref' => $this->decode($contract->completion_date_source_ref),
            'approved_programme_ref' => $programmeRef,
            'revisions' => $revisions->map(fn (object $row): array => $this->revision($row))->all(),
            'reviews' => $reviews->map(static fn (object $row): array => ['programme_id' => $row->programme_id, 'programme_revision_id' => $row->programme_revision_id, 'business_version' => (int) $row->programme_business_version, 'decision' => $row->decision, 'reason' => $row->reason, 'role_reference' => $row->role_reference, 'resident_engineer_override' => (bool) $row->resident_engineer_override, 'contract_completion_date' => $row->contract_completion_date, 'planned_completion_date' => $row->planned_completion_date, 'actor_customer_account_id' => $row->actor_customer_account_id, 'event_id' => $row->event_id, 'recorded_at' => (string) $row->recorded_at])->all(),
            'weekly_reports' => $weeklyReports,
        ]];
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    public function saveDraft(User $user, string $contractId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        try {
            $activities = ContractProgrammeActivitySet::normalize($input['activities']);
        } catch (\InvalidArgumentException) {
            return ['status' => 'invalid-activities'];
        }
        $fingerprint = $this->fingerprint($contractId, $actor->id, $input);

        return DB::transaction(function () use ($user, $actor, $contractId, $commandId, $input, $activities, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($actor->company_id !== $contract->awarded_company_id) {
                return ['status' => 'denied'];
            }
            if ($this->roles($actor->id, $actor->company_id, $contract, 'contract.programme.submit', AppointmentRequirement::None, ['contractor-site-manager']) === []) {
                return ['status' => 'denied'];
            }
            $replay = $this->replay($commandId, $actor->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            if ((int) $contract->business_version !== $input['expected_contract_business_version'] || (int) $contract->record_version !== $input['expected_contract_record_version']) {
                return ['status' => 'version-conflict'];
            }
            $acceptedLoa = $this->decode($contract->accepted_loa_ref);
            if (! in_array($contract->state, ['Draft', 'Active'], true) || ! $this->validReference($acceptedLoa)) {
                return ['status' => 'contract-inactive'];
            }
            $programmeIds = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->distinct()->pluck('programme_id')->all();
            if (count($programmeIds) > 1) {
                return ['status' => 'programme-identity-conflict'];
            }
            $registeredProgrammeId = $programmeIds[0] ?? null;
            if ($registeredProgrammeId !== null && isset($input['programme_id']) && $input['programme_id'] !== $registeredProgrammeId) {
                return ['status' => 'programme-identity-conflict'];
            }
            if ($registeredProgrammeId === null && isset($input['programme_id'])) {
                return ['status' => 'programme-identity-conflict'];
            }
            $programmeId = $registeredProgrammeId ?? (string) Str::uuid();
            $current = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->where('programme_id', $programmeId)->orderByDesc('business_version')->lockForUpdate()->first();
            if ($current !== null && ! in_array($current->status, ['Draft', 'Rejected'], true)) {
                return ['status' => 'revision-locked'];
            }
            $isNewRevision = $current === null || $current->status === 'Rejected';
            $version = $current === null ? 1 : (int) $current->business_version + ($isNewRevision ? 1 : 0);
            $revisionId = $isNewRevision ? (string) Str::uuid() : $current->id;
            $now = now();
            $facts = ['programme_id' => $programmeId, 'id' => $revisionId, 'contract_id' => $contractId, 'project_id' => $contract->project_id, 'awarded_company_id' => $contract->awarded_company_id,
                'contract_business_version' => (int) $contract->business_version, 'business_version' => $version, 'record_version' => $current === null ? 1 : (int) $current->record_version + 1,
                'status' => 'Draft', 'source_file_version_id' => $input['source_file_version_id'] ?? null, 'activities' => json_encode($activities, JSON_THROW_ON_ERROR),
                'planned_completion_date' => $input['planned_completion_date'], 'created_by_customer_account_id' => $isNewRevision ? $actor->id : $current->created_by_customer_account_id, 'submitted_at' => null, 'updated_at' => $now, 'created_at' => $isNewRevision ? $now : $current->created_at];
            if ($facts['source_file_version_id'] !== null && ! $this->sourceFileBelongsToContract($facts['source_file_version_id'], $contractId, $actor->company_id, $programmeId, $version)) {
                return ['status' => 'invalid-source'];
            }
            if ($isNewRevision) {
                DB::table('contract_programme_revisions')->insert($facts);
            } else {
                DB::table('contract_programme_revisions')->where('id', $current->id)->update($facts);
            }
            DB::table('contracts')->where('id', $contractId)->update(['record_version' => (int) $contract->record_version + 1, 'updated_at' => $now]);
            $result = ['contract_id' => $contractId, 'programme_id' => $programmeId, 'programme_revision_id' => $revisionId, 'business_version' => $version, 'record_version' => $facts['record_version'], 'contract_record_version' => (int) $contract->record_version + 1, 'status' => 'Draft', 'source_file_version_id' => $facts['source_file_version_id'], 'event_id' => (string) Str::uuid()];
            $this->record($contract, $actor->id, $commandId, 'draft.saved', $fingerprint, $result, ['programmeId' => $programmeId, 'businessVersion' => $version]);

            return ['status' => $isNewRevision ? 'created' : 'updated', 'data' => $result];
        }, 3);
    }

    /** @return array<string,mixed> */
    public function submit(User $user, string $contractId, string $programmeId, int $expectedContractVersion, int $expectedRecordVersion, int $expectedProgrammeVersion, string $commandId): array
    {
        return $this->transition($user, $contractId, $programmeId, $commandId, 'submit', compact('expectedContractVersion', 'expectedRecordVersion', 'expectedProgrammeVersion'), []);
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    public function review(User $user, string $contractId, string $programmeId, string $commandId, array $input): array
    {
        return $this->transition($user, $contractId, $programmeId, $commandId, 'review', $input, []);
    }

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    public function weekly(User $user, string $contractId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $fingerprint = $this->fingerprint($contractId, $actor->id, $input);

        return DB::transaction(function () use ($user, $actor, $contractId, $commandId, $input, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($actor->company_id !== $contract->awarded_company_id) {
                return ['status' => 'denied'];
            }
            $roles = $this->roles($actor->id, $actor->company_id, $contract, 'contract.progress.submit', AppointmentRequirement::None, ['contractor-site-manager']);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $replay = $this->replay($commandId, $actor->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $baseline = $this->decode($contract->approved_programme_ref);
            if ($contract->programme_status !== 'BaselineLocked' || $baseline === null) {
                return ['status' => 'baseline-unavailable'];
            }
            if ($contract->state !== 'Active') {
                return ['status' => 'contract-inactive'];
            }
            if ((int) $contract->business_version !== $input['expected_contract_business_version']) {
                return ['status' => 'version-conflict'];
            }
            if (! is_array($input['actuals']) || ! array_is_list($input['actuals']) || $input['actuals'] === []) {
                return ['status' => 'invalid-actuals'];
            }
            $baselineProgrammeId = $baseline['recordId'] ?? $baseline['record_id'] ?? '';
            $baselineVersion = $baseline['businessVersion'] ?? $baseline['business_version'] ?? -1;
            $baselineRevision = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->where('programme_id', $baselineProgrammeId)->where('business_version', $baselineVersion)->first();
            if ($baselineRevision === null) {
                return ['status' => 'baseline-unavailable'];
            }
            $baselineActivities = json_decode($baselineRevision->activities, true, 512, JSON_THROW_ON_ERROR);
            $known = array_column($baselineActivities, 'activity_id');
            $actualIds = [];
            foreach ($input['actuals'] as $actual) {
                if (! is_array($actual) || ! is_string($actual['activity_id'] ?? null) || ! in_array($actual['activity_id'], $known, true) || isset($actualIds[$actual['activity_id']])) {
                    return ['status' => 'invalid-actuals'];
                }
                $percentComplete = $actual['percent_complete'] ?? null;
                if ((! is_int($percentComplete) && ! is_float($percentComplete)) || ! is_finite((float) $percentComplete) || $percentComplete < 0 || $percentComplete > 100) {
                    return ['status' => 'invalid-actuals'];
                }
                $actualIds[$actual['activity_id']] = true;
                $actualStart = $actual['actual_start'] ?? null;
                $actualEnd = $actual['actual_end'] ?? null;
                if (($actualStart !== null && ! $this->isDateOnly($actualStart)) || ($actualEnd !== null && ! $this->isDateOnly($actualEnd))) {
                    return ['status' => 'invalid-actuals'];
                }
                if ($actualStart !== null && $actualEnd !== null && $actualEnd < $actualStart) {
                    return ['status' => 'invalid-actuals'];
                }
                if (($actualStart !== null && $actualStart > $input['week_ending']) || ($actualEnd !== null && $actualEnd > $input['week_ending'])) {
                    return ['status' => 'invalid-actuals'];
                }
            }
            if (isset($input['correction_of_report_id'])) {
                $prior = DB::table('contract_weekly_progress_reports')->where('id', $input['correction_of_report_id'])->where('contract_id', $contractId)->first();
                // Corrections may continue from the current tip, but must not fork immutable history.
                $alreadyCorrected = $prior !== null && DB::table('contract_weekly_progress_reports')->where('contract_id', $contractId)->where('correction_of_report_id', $prior->id)->exists();
                if ($prior === null || $alreadyCorrected || $prior->week_ending !== $input['week_ending'] || $prior->baseline_programme_id !== $baselineProgrammeId || (int) $prior->baseline_business_version !== (int) $baselineVersion || trim((string) ($input['correction_reason'] ?? '')) === '') {
                    return ['status' => 'invalid-correction'];
                }
            } elseif (! empty($input['correction_reason']) || DB::table('contract_weekly_progress_reports')->where('contract_id', $contractId)->where('week_ending', $input['week_ending'])->whereNull('correction_of_report_id')->exists()) {
                return ['status' => 'week-already-reported'];
            }
            $id = (string) Str::uuid();
            $event = (string) Str::uuid();
            $now = now();
            $data = ['contract_id' => $contractId, 'project_id' => $contract->project_id, 'awarded_company_id' => $contract->awarded_company_id,
                'baseline_programme_id' => $baselineProgrammeId, 'baseline_business_version' => $baselineVersion, 'week_ending' => $input['week_ending'],
                'actuals' => json_encode($input['actuals'], JSON_THROW_ON_ERROR), 'correction_of_report_id' => $input['correction_of_report_id'] ?? null,
                'correction_reason' => $input['correction_reason'] ?? null, 'submitted_by_customer_account_id' => $actor->id, 'recorded_at' => $now, 'event_id' => $event];
            DB::table('contract_weekly_progress_reports')->insert(['id' => $id, ...$data]);
            $result = ['report_id' => $id, 'programme_id' => $baselineProgrammeId, 'business_version' => $baselineVersion, 'event_id' => $event, 'week_ending' => $input['week_ending'], 'baseline' => ['programme_id' => $baselineProgrammeId, 'business_version' => $baselineVersion], 'correction_of_report_id' => $data['correction_of_report_id'], 'recorded_at' => $now->toISOString()];
            $this->record($contract, $actor->id, $commandId, 'progress.submitted', $fingerprint, $result, ['reportId' => $id, 'baseline' => $result['baseline']]);
            $this->recordMilestoneDateVarianceSources($contract, $actor->company_id, $id, $result['event_id'], $baselineProgrammeId, (int) $baselineVersion, $input['week_ending'], $input['actuals'], $baselineActivities, $data['correction_of_report_id'], $now);

            return ['status' => 'created', 'data' => $result];
        }, 3);
    }

    /**
     * @param  list<array<string,mixed>>  $actuals
     * @param  list<array<string,mixed>>  $baselineActivities
     */
    private function recordMilestoneDateVarianceSources(object $contract, string $companyId, string $reportId, string $reportEventId, string $programmeId, int $programmeVersion, string $weekEnding, array $actuals, array $baselineActivities, ?string $correctionOfReportId, \DateTimeInterface $recordedAt): void
    {
        $eventTime = Carbon::instance($recordedAt)->startOfSecond();
        $occurredAt = $eventTime->toISOString();
        $activities = [];
        foreach ($baselineActivities as $activity) {
            if (is_string($activity['activity_id'] ?? null)) {
                $activities[$activity['activity_id']] = $activity;
            }
        }

        foreach ($actuals as $actual) {
            if (! is_string($actual['activity_id'] ?? null) || ! is_string($actual['actual_end'] ?? null)) {
                continue;
            }
            $baseline = $activities[$actual['activity_id']] ?? null;
            $milestoneRef = $baseline['milestone_ref'] ?? null;
            $plannedEnd = $baseline['planned_end'] ?? null;
            if (! is_string($milestoneRef) || trim($milestoneRef) === '' || mb_strlen($milestoneRef) > 200
                || ! $this->isDateOnly($plannedEnd) || ! $this->isDateOnly($actual['actual_end']) || $actual['actual_end'] <= $plannedEnd) {
                continue;
            }

            $eventId = (string) Str::uuid();
            $programmeRef = ['recordType' => 'contract-programme', 'recordId' => $programmeId, 'businessVersion' => $programmeVersion];
            $reportRef = ['recordType' => 'contract-weekly-progress-report', 'recordId' => $reportId, 'businessVersion' => 1];
            $envelope = [
                'eventId' => $eventId,
                'eventType' => 'contracts.programme.milestone-date-variance.recorded',
                'schemaVersion' => 1,
                'producer' => ['module' => 'contracts', 'version' => '1.0.0'],
                'source' => $reportRef,
                'scope' => ['projectId' => $contract->project_id, 'companyId' => $companyId, 'contractId' => $contract->id],
                'occurredAt' => $occurredAt,
                'recordedAt' => $occurredAt,
                'causationId' => $reportEventId,
                'payload' => [
                    'kind' => 'reported-milestone-date-variance-source',
                    'programmeRef' => $programmeRef,
                    'reportRef' => $reportRef,
                    'activityId' => $actual['activity_id'],
                    'milestoneRef' => $milestoneRef,
                    'plannedEnd' => $plannedEnd,
                    'reportedActualEnd' => $actual['actual_end'],
                    'weekEnding' => $weekEnding,
                    'correctionOfReportId' => $correctionOfReportId,
                ],
            ];
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => $envelope['eventType'],
                'schema_version' => 1,
                'aggregate_type' => 'contract.programme-milestone-variance',
                'aggregate_id' => $reportId,
                'scope_company_id' => $companyId,
                'scope_project_id' => $contract->project_id,
                'payload' => json_encode($envelope, JSON_THROW_ON_ERROR),
                'occurred_at' => $eventTime,
                'available_at' => $eventTime,
                'created_at' => $eventTime,
                'updated_at' => $eventTime,
            ]);
        }
    }

    private function isDateOnly(mixed $value): bool
    {
        if (! is_string($value) || ! preg_match('/^\\d{4}-\\d{2}-\\d{2}$/', $value)) {
            return false;
        }
        [$year, $month, $day] = array_map('intval', explode('-', $value));

        return checkdate($month, $day, $year);
    }

    /**
     * @param  array<string,mixed>  $report
     * @param  list<array<string,mixed>>  $baselineActivities
     * @return list<array<string,mixed>>
     */
    private function scheduleComparison(array $report, array $baselineActivities): array
    {
        $baselineById = [];
        foreach ($baselineActivities as $activity) {
            if (is_string($activity['activity_id'] ?? null)) {
                $baselineById[$activity['activity_id']] = $activity;
            }
        }

        $comparisons = [];
        foreach ($report['actuals'] as $actual) {
            if (! is_array($actual) || ! is_string($actual['activity_id'] ?? null)) {
                continue;
            }
            $baseline = $baselineById[$actual['activity_id']] ?? null;
            if ($baseline === null) {
                continue;
            }
            $plannedStart = $baseline['planned_start'] ?? null;
            $plannedEnd = $baseline['planned_end'] ?? null;
            $actualStart = $actual['actual_start'] ?? null;
            $actualEnd = $actual['actual_end'] ?? null;
            $percentComplete = $actual['percent_complete'] ?? null;
            $criticalPath = ($baseline['critical_path'] ?? false) === true;
            $pastPlannedEnd = is_string($plannedEnd) && $report['week_ending'] > $plannedEnd;
            $criticalActivityDelayed = $criticalPath && (
                (is_string($actualEnd) && is_string($plannedEnd) && $actualEnd > $plannedEnd)
                || ($actualEnd === null && $pastPlannedEnd && is_numeric($percentComplete) && (float) $percentComplete < 100)
            );

            $comparisons[] = [
                'activity_id' => $actual['activity_id'],
                'critical_path' => $criticalPath,
                'planned_start' => $plannedStart,
                'actual_start' => $actualStart,
                'start_variance_calendar_days' => $this->calendarDayVariance($plannedStart, $actualStart),
                'planned_end' => $plannedEnd,
                'actual_end' => $actualEnd,
                'end_variance_calendar_days' => $this->calendarDayVariance($plannedEnd, $actualEnd),
                'percent_complete' => $percentComplete,
                'critical_activity_delayed' => $criticalActivityDelayed,
                // No approved planned-progress curve exists from which to calculate a completion variance.
                'completion_variance_percent_points' => null,
                'completion_variance_status' => 'unavailable-no-versioned-planned-progress-curve',
            ];
        }

        return $comparisons;
    }

    private function calendarDayVariance(mixed $plannedDate, mixed $actualDate): ?int
    {
        if (! $this->isDateOnly($plannedDate) || ! $this->isDateOnly($actualDate)) {
            return null;
        }

        $planned = new \DateTimeImmutable($plannedDate);
        $actual = new \DateTimeImmutable($actualDate);
        $difference = $planned->diff($actual);

        return ($difference->invert === 1 ? -1 : 1) * $difference->days;
    }

    /**
     * @param  array<string,mixed>  $versions
     * @param  array<string,mixed>  $unused
     * @return array<string,mixed> /
     */
    private function transition(User $user, string $contractId, string $programmeId, string $commandId, string $action, array $versions, array $unused): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $fingerprint = $this->fingerprint($contractId, $actor->id, ['programme_id' => $programmeId, 'action' => $action, ...$versions]);

        return DB::transaction(function () use ($user, $actor, $contractId, $programmeId, $commandId, $action, $versions, $fingerprint): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $contract = DB::table('contracts')->where('id', $contractId)->lockForUpdate()->first();
            if ($contract === null) {
                return ['status' => 'inaccessible'];
            }
            if ($action === 'submit' && $actor->company_id !== $contract->awarded_company_id) {
                return ['status' => 'denied'];
            }
            if ($action === 'review' && in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true)) {
                return ['status' => 'denied'];
            }
            $permission = $action === 'submit' ? 'contract.programme.submit' : 'contract.programme.review';
            $allowedRoles = $action === 'submit' ? ['contractor-site-manager'] : ['execution-scheduler', 'execution-resident-engineer'];
            $appointment = $action === 'submit' ? AppointmentRequirement::None : AppointmentRequirement::Execution;
            $roles = $this->roles($actor->id, $actor->company_id, $contract, $permission, $appointment, $allowedRoles);
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $replay = $this->replay($commandId, $actor->id, $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            if ((int) $contract->business_version !== (int) ($versions['expected_contract_business_version'] ?? $versions['expectedContractVersion'] ?? 0)
                || (int) $contract->record_version !== (int) ($versions['expected_contract_record_version'] ?? $versions['expectedRecordVersion'] ?? 0)) {
                return ['status' => 'version-conflict'];
            }
            $revision = DB::table('contract_programme_revisions')->where('contract_id', $contractId)->where('programme_id', $programmeId)->orderByDesc('business_version')->lockForUpdate()->first();
            if ($revision === null || (int) $revision->business_version !== (int) ($versions['expected_programme_business_version'] ?? $versions['expectedProgrammeVersion'] ?? 0)) {
                return ['status' => 'revision-conflict'];
            }
            if ((int) $revision->contract_business_version !== (int) $contract->business_version) {
                return ['status' => 'contract-version-stale'];
            }
            if ($action === 'review' && $revision->created_by_customer_account_id === $actor->id) {
                return ['status' => 'self-review'];
            }
            if ($action === 'submit') {
                if ($revision->status !== 'Draft' || $revision->source_file_version_id === null) {
                    return ['status' => 'draft-incomplete'];
                }
                $newStatus = 'Submitted';
                $reason = null;
                $override = false;
            } else {
                $decision = $versions['decision'] ?? null;
                $reason = isset($versions['reason']) ? trim((string) $versions['reason']) : null;
                if (! in_array($decision, ['approve', 'reject'], true) || ($decision === 'reject' && ($reason === null || $reason === ''))) {
                    return ['status' => 'invalid-decision'];
                }
                if ($decision === 'reject' && ! empty($versions['resident_engineer_override'])) {
                    return ['status' => 'invalid-override'];
                }
                if ($revision->status !== 'Submitted') {
                    return ['status' => 'revision-locked'];
                }
                $override = (bool) ($versions['resident_engineer_override'] ?? false);
                if ($decision === 'approve') {
                    if ($contract->completion_date === null || ! $this->validReference($this->decode($contract->completion_date_source_ref))) {
                        return ['status' => 'completion-date-unavailable'];
                    }
                    $mismatch = $revision->planned_completion_date !== $contract->completion_date;
                    if ($mismatch && (! $override || ! in_array('execution-resident-engineer', $roles, true) || $reason === null || $reason === '')) {
                        return ['status' => 'completion-date-mismatch'];
                    }
                    if (! $mismatch && $override) {
                        return ['status' => 'invalid-override'];
                    }
                    $newStatus = 'Approved';
                } else {
                    $newStatus = 'Rejected';
                }
            }
            $event = (string) Str::uuid();
            $now = now();
            DB::table('contract_programme_revisions')->where('id', $revision->id)->update(['status' => $newStatus, 'submitted_at' => $action === 'submit' ? $now : $revision->submitted_at, 'updated_at' => $now, 'record_version' => (int) $revision->record_version + 1]);
            if ($action === 'review') {
                $reviewRole = $override ? 'execution-resident-engineer' : $roles[0];
                DB::table('contract_programme_reviews')->insert(['id' => (string) Str::uuid(), 'programme_id' => $programmeId, 'programme_revision_id' => $revision->id, 'contract_id' => $contractId, 'project_id' => $contract->project_id, 'actor_customer_account_id' => $actor->id, 'role_reference' => $reviewRole, 'decision' => $newStatus, 'reason' => $reason, 'resident_engineer_override' => $override, 'contract_completion_date' => $contract->completion_date, 'planned_completion_date' => $revision->planned_completion_date, 'programme_business_version' => $revision->business_version, 'recorded_at' => $now, 'event_id' => $event]);
            }
            $result = ['contract_id' => $contractId, 'programme_id' => $programmeId, 'programme_revision_id' => $revision->id, 'business_version' => (int) $revision->business_version, 'status' => $newStatus, 'event_id' => $event];
            if ($action === 'review' && $newStatus === 'Approved') {
                $ref = ['recordType' => 'programme', 'recordId' => $programmeId, 'businessVersion' => (int) $revision->business_version];
                DB::table('contracts')->where('id', $contractId)->update(['programme_status' => 'BaselineLocked', 'approved_programme_ref' => json_encode($ref, JSON_THROW_ON_ERROR), 'record_version' => (int) $contract->record_version + 1, 'updated_at' => $now]);
                $result['approved_programme_ref'] = $ref;
            } else {
                DB::table('contracts')->where('id', $contractId)->update(['record_version' => (int) $contract->record_version + 1, 'updated_at' => $now]);
            }
            $this->record($contract, $actor->id, $commandId, $action === 'submit' ? 'programme.submitted' : 'programme.'.$newStatus, $fingerprint, $result, ['programmeId' => $programmeId, 'businessVersion' => (int) $revision->business_version, 'roleReference' => $roles[0], 'reason' => $reason, 'residentEngineerOverride' => $override]);
            if ($action === 'review') {
                $this->projectNotifications->recordIfCurrent(
                    $event,
                    $contract->project_id,
                    $revision->created_by_customer_account_id,
                    ContractProgrammeDecisionNoticeResolver::SOURCE_TYPE,
                    $revision->id,
                    (int) $revision->business_version,
                );
            }

            return ['status' => 'created', 'data' => $result];
        }, 3);
    }

    /**
     * @param  list<string>  $allowed
     * @return list<string>
     */
    private function roles(string $actorId, string $companyId, object $contract, string $permission, AppointmentRequirement $appointment, array $allowed): array
    {
        $account = $this->authority->activeCustomerAccountForId($actorId);
        if ($account === null || $account->company_id !== $companyId) {
            return [];
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest($actorId, $permission, ScopedGrantScope::contract($contract->project_id, $contract->id), $appointment, now(), $allowed, phase: 'Contracts', recordState: $contract->state));
    }

    private function sourceFileBelongsToContract(string $fileVersionId, string $contractId, string $companyId, string $programmeId, int $version): bool
    {
        return DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->where('scope_contract_id', $contractId)->where('uploader_company_id', $companyId)->where('owning_record_type', 'contract-programme')->where('owning_record_id', $programmeId)->where('owning_business_version', $version)->exists();
    }

    /** @return array<string,mixed>|null */
    private function replay(string $commandId, string $actorId, string $fingerprint): ?array
    {
        $prior = DB::table('contract_programme_commands')->where('command_id', $commandId)->lockForUpdate()->first();
        if ($prior === null) {
            return null;
        }

        return $prior->actor_customer_account_id === $actorId && hash_equals($prior->command_fingerprint, $fingerprint)
            ? ['status' => 'replayed', 'data' => json_decode($prior->result, true, 512, JSON_THROW_ON_ERROR)] : ['status' => 'retry-conflict'];
    }

    /**
     * @param  array<string,mixed>  $result
     * @param  array<string,mixed>  $metadata
     */
    private function record(object $contract, string $actorId, string $commandId, string $action, string $fingerprint, array $result, array $metadata): void
    {
        $now = now();
        $event = $result['event_id'] ?? (string) Str::uuid();
        $result['event_id'] = $event;
        DB::table('contract_programme_commands')->insert(['command_id' => $commandId, 'contract_id' => $contract->id, 'programme_id' => $result['programme_id'] ?? null, 'business_version' => $result['business_version'] ?? null, 'actor_customer_account_id' => $actorId, 'action' => $action, 'command_fingerprint' => $fingerprint, 'result' => json_encode($result, JSON_THROW_ON_ERROR), 'created_at' => $now]);
        DB::table('contract_programme_audits')->insert(['id' => (string) Str::uuid(), 'event_id' => $event, 'contract_id' => $contract->id, 'project_id' => $contract->project_id, 'actor_customer_account_id' => $actorId, 'programme_id' => $result['programme_id'] ?? '00000000-0000-0000-0000-000000000000', 'business_version' => $result['business_version'] ?? 0, 'action' => 'contracts.'.$action, 'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'created_at' => $now]);
        $actorCompanyId = DB::table('customer_accounts')->where('id', $actorId)->value('company_id') ?? $contract->owner_company_id;
        DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $event, 'event_type' => 'contracts.'.$action, 'schema_version' => 1, 'aggregate_type' => 'contract', 'aggregate_id' => $contract->id, 'scope_company_id' => $actorCompanyId, 'scope_project_id' => $contract->project_id, 'payload' => json_encode(['kind' => 'contract-programme-transition', 'result' => $result, 'attribution' => ['actorId' => $actorId]], JSON_THROW_ON_ERROR), 'occurred_at' => $now, 'available_at' => $now, 'created_at' => $now, 'updated_at' => $now]);
    }

    /** @param array<string,mixed> $value */
    private function fingerprint(string $contractId, string $actorId, array $value): string
    {
        return hash('sha256', json_encode(['contract' => $contractId, 'actor' => $actorId, 'input' => $value], JSON_THROW_ON_ERROR));
    }

    /**
     * @return array<string, mixed>|null
     */
    private function decode(mixed $value): ?array
    {
        if ($value === null) {
            return null;
        }

        $decoded = is_string($value) ? json_decode($value, true) : $value;

        return is_array($decoded) ? $decoded : null;
    }

    /** @param array<string,mixed>|null $reference */
    private function validReference(?array $reference): bool
    {
        return AcceptedLetterOfAwardReference::from($reference) !== null;
    }

    /**
     * @return array<string, mixed>
     */
    private function revision(object $row): array
    {
        return ['programme_id' => $row->programme_id, 'revision_id' => $row->id, 'business_version' => (int) $row->business_version, 'record_version' => (int) $row->record_version, 'status' => $row->status, 'contract_business_version' => (int) $row->contract_business_version, 'source_file_version_id' => $row->source_file_version_id, 'planned_completion_date' => $row->planned_completion_date, 'activities' => json_decode($row->activities, true, 512, JSON_THROW_ON_ERROR), 'created_by_customer_account_id' => $row->created_by_customer_account_id, 'created_at' => (string) $row->created_at, 'updated_at' => (string) $row->updated_at, 'submitted_at' => $row->submitted_at];
    }

    /**
     * @return array<string, mixed>
     */
    private function report(object $row): array
    {
        return ['report_id' => $row->id, 'baseline' => ['programme_id' => $row->baseline_programme_id, 'business_version' => (int) $row->baseline_business_version], 'week_ending' => $row->week_ending, 'actuals' => json_decode($row->actuals, true, 512, JSON_THROW_ON_ERROR), 'correction_of_report_id' => $row->correction_of_report_id, 'correction_reason' => $row->correction_reason, 'submitted_by_customer_account_id' => $row->submitted_by_customer_account_id, 'recorded_at' => (string) $row->recorded_at];
    }
}
