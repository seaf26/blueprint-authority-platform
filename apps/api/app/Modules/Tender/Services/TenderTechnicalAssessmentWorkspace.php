<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class TenderTechnicalAssessmentWorkspace
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @return array<string,mixed> */
    public function read(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = DB::table('tender_packages')->where('id', $tenderId)->where('state', 'published')->first();
        if ($package === null) {
            return ['status' => 'inaccessible'];
        }
        $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)
            ->where('package_business_version', $package->business_version)->orderByDesc('business_version')->first();
        if ($configuration === null || ! $this->authorized($actor->id, $package->project_id, $tenderId, $configuration->id)) {
            return ['status' => 'denied'];
        }
        $criteria = DB::table('tender_evaluation_criteria')->where('configuration_id', $configuration->id)->orderBy('criterion_key')->get()
            ->map(static fn (object $row): array => ['criterion_id' => $row->criterion_key, 'label' => $row->label, 'label_ar' => $row->label_ar, 'weight' => (float) $row->weight, 'minimum_score' => (float) $row->minimum_score, 'maximum_score' => (float) $row->maximum_score, 'evidence_required' => (bool) $row->evidence_required])->all();
        if ($criteria === []) {
            return ['status' => 'unavailable'];
        }
        $bids = DB::table('tender_sealed_bids as bid')
            ->join('tender_registrations as registration', 'registration.id', '=', 'bid.registration_id')
            ->join('tender_prequalification_attempts as attempt', 'attempt.registration_id', '=', 'registration.id')
            ->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
            ->join('tender_sealed_bid_evidence as evidence', function ($join): void {
                $join->on('evidence.sealed_bid_id', '=', 'bid.id')->where('evidence.envelope', '=', 'technical');
            })
            ->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
            ->leftJoin('tender_bid_revisions as revision', 'revision.id', '=', 'head.current_revision_id')
            ->where('bid.tender_package_id', $tenderId)->where('bid.package_business_version', $package->business_version)
            ->where('registration.state', 'registered')->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')
            ->whereNotExists(static fn ($q) => $q->selectRaw('1')->from('tender_prequalification_attempts as newer')->whereColumn('newer.registration_id', 'attempt.registration_id')->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number'))
            ->orderBy('bid.server_received_at')->get(['bid.id', 'bid.company_id', 'bid.business_version', 'bid.server_received_at', 'evidence.file_version_id as base_technical_file_version_id', 'head.current_business_version as revision_business_version', 'revision.technical_file_version_id as revision_technical_file_version_id']);
        $records = [];
        foreach ($bids as $bid) {
            $version = (int) ($bid->revision_business_version ?? $bid->business_version);
            $technicalFileId = $bid->revision_technical_file_version_id ?? $bid->base_technical_file_version_id;
            $team = DB::table('tender_bid_team_members')->where('sealed_bid_id', $bid->id)->where('bid_version', '<=', $version)->orderBy('name')->get(['id', 'name', 'role', 'cv_file_version_id', 'cv_version'])
                ->map(static fn (object $member): array => ['member_id' => $member->id, 'name' => $member->name, 'role' => $member->role, 'cv_file_version_id' => $member->cv_file_version_id, 'cv_version' => (int) $member->cv_version])->all();
            $assessment = DB::table('tender_technical_assessments')->where('sealed_bid_id', $bid->id)->where('assessor_customer_account_id', $actor->id)->where('configuration_id', $configuration->id)->orderByDesc('assessment_version')->first();
            $scores = $assessment === null ? [] : DB::table('tender_technical_assessment_scores')->where('assessment_id', $assessment->id)->orderBy('criterion_key')->get(['criterion_key', 'score', 'evidence_file_version_id', 'rationale'])->map(static fn (object $score): array => ['criterion_id' => $score->criterion_key, 'score' => (float) $score->score, 'evidence_file_version_id' => $score->evidence_file_version_id, 'rationale' => $score->rationale])->all();
            $records[] = ['bid_id' => $bid->id, 'company_id' => $bid->company_id, 'bid_version' => $version, 'package_version' => (int) $package->business_version, 'technical_file_version_id' => $technicalFileId, 'team_members' => $team, 'assessment_id' => $assessment?->id, 'assessment_version' => $assessment === null ? null : (int) $assessment->assessment_version, 'weighted_score_percentage' => $assessment === null ? null : (float) $assessment->weighted_score_percentage, 'scores' => $scores];
        }

        return ['status' => 'ready', 'data' => ['tender_id' => $tenderId, 'project_id' => $package->project_id, 'package_version' => (int) $package->business_version, 'package_record_version' => (int) $package->record_version, 'configuration_version' => (int) $configuration->business_version, 'criteria' => $criteria, 'bids' => $records]];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function record(User $user, string $tenderId, string $bidId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $bidId, $commandId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published') {
                return ['status' => 'inaccessible'];
            }
            $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->where('package_business_version', $package->business_version)->orderByDesc('business_version')->first();
            if ($configuration === null || (int) $configuration->business_version !== $input['configuration_version'] || (int) $package->business_version !== $input['package_version'] || ! $this->authorized($actor->id, $package->project_id, $tenderId, $configuration->id)) {
                return ['status' => 'denied'];
            }
            $bid = DB::table('tender_sealed_bids as bid')->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')->leftJoin('tender_bid_revisions as revision', 'revision.id', '=', 'head.current_revision_id')->where('bid.id', $bidId)->where('bid.tender_package_id', $tenderId)->where('bid.package_business_version', $package->business_version)->first(['bid.*', 'head.current_business_version as revision_business_version', 'revision.technical_file_version_id as revision_technical_file_version_id']);
            if ($bid === null || (int) ($bid->revision_business_version ?? $bid->business_version) !== $input['bid_version']) {
                return ['status' => 'stale'];
            }
            $eligible = DB::table('tender_registrations as registration')->join('tender_prequalification_attempts as attempt', 'attempt.registration_id', '=', 'registration.id')->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')->where('registration.id', $bid->registration_id)->where('registration.state', 'registered')->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')->whereNotExists(static fn ($q) => $q->selectRaw('1')->from('tender_prequalification_attempts as newer')->whereColumn('newer.registration_id', 'attempt.registration_id')->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number'))->exists();
            if (! $eligible) {
                return ['status' => 'invalid'];
            }
            $criteria = DB::table('tender_evaluation_criteria')->where('configuration_id', $configuration->id)->get()->keyBy('criterion_key');
            $scores = $input['scores'];
            if (count($scores) !== $criteria->count() || count(array_unique(array_column($scores, 'criterion_id'))) !== count($scores)) {
                return ['status' => 'invalid'];
            }
            $technical = $bid->revision_technical_file_version_id ?? DB::table('tender_sealed_bid_evidence')->where('sealed_bid_id', $bidId)->where('envelope', 'technical')->value('file_version_id');
            $allowedEvidence = array_filter([$technical, ...DB::table('tender_bid_team_members')->where('sealed_bid_id', $bidId)->where('bid_version', '<=', $input['bid_version'])->pluck('cv_file_version_id')->all()]);
            $totalWeight = 0.0;
            $weighted = 0.0;
            foreach ($scores as $score) {
                $criterion = $criteria->get($score['criterion_id']);
                if ($criterion === null || $score['score'] < (float) $criterion->minimum_score || $score['score'] > (float) $criterion->maximum_score || ($criterion->evidence_required && ! in_array($score['evidence_file_version_id'], $allowedEvidence, true)) || ($score['evidence_file_version_id'] !== null && ! in_array($score['evidence_file_version_id'], $allowedEvidence, true))) {
                    return ['status' => 'invalid'];
                }
                $weight = (float) $criterion->weight;
                $totalWeight += $weight;
                $weighted += $weight * (($score['score'] - (float) $criterion->minimum_score) / ((float) $criterion->maximum_score - (float) $criterion->minimum_score));
            }
            $fingerprint = hash('sha256', json_encode(['tender' => $tenderId, 'bid' => $bidId, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = DB::table('tender_technical_assessments')->where('command_id', $commandId)->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint) && $prior->assessor_customer_account_id === $actor->id ? ['status' => 'replayed', 'data' => ['assessment_id' => $prior->id, 'assessment_version' => (int) $prior->assessment_version, 'weighted_score_percentage' => (float) $prior->weighted_score_percentage]] : ['status' => 'retry-conflict'];
            }
            $latest = (int) DB::table('tender_technical_assessments')->where('sealed_bid_id', $bidId)->where('assessor_customer_account_id', $actor->id)->where('configuration_id', $configuration->id)->max('assessment_version');
            $id = (string) Str::uuid();
            $at = now();
            $percentage = $totalWeight > 0 ? round($weighted / $totalWeight * 100, 3) : 0.0;
            DB::table('tender_technical_assessments')->insert(['id' => $id, 'tender_package_id' => $tenderId, 'sealed_bid_id' => $bidId, 'configuration_id' => $configuration->id, 'assessor_customer_account_id' => $actor->id, 'package_business_version' => (int) $package->business_version, 'bid_business_version' => $input['bid_version'], 'configuration_business_version' => (int) $configuration->business_version, 'assessment_version' => $latest + 1, 'weighted_score_percentage' => $percentage, 'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at]);
            foreach ($scores as $score) {
                DB::table('tender_technical_assessment_scores')->insert(['id' => (string) Str::uuid(), 'assessment_id' => $id, 'criterion_key' => $score['criterion_id'], 'score' => $score['score'], 'evidence_file_version_id' => $score['evidence_file_version_id'], 'rationale' => $score['rationale'], 'created_at' => $at]);
            }
            DB::table('tender_package_audits')->insert(['id' => (string) Str::uuid(), 'action' => 'tender.technical-assessment.record', 'actor_customer_account_id' => $actor->id, 'company_id' => $package->owner_company_id, 'project_id' => $package->project_id, 'tender_package_id' => $tenderId, 'metadata' => json_encode(['bidId' => $bidId, 'assessmentId' => $id, 'assessmentVersion' => $latest + 1, 'configurationVersion' => (int) $configuration->business_version], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at]);

            return ['status' => 'created', 'data' => ['assessment_id' => $id, 'assessment_version' => $latest + 1, 'weighted_score_percentage' => $percentage]];
        }, 3);
    }

    private function authorized(string $accountId, string $projectId, string $tenderId, string $configurationId): bool
    {
        if (! DB::table('tender_evaluation_committee_members')->where('configuration_id', $configurationId)->where('customer_account_id', $accountId)->exists()) {
            return false;
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest($accountId, 'tender.evaluation.score', ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None, now(), ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'], phase: 'Tender', recordState: 'published')) !== [];
    }
}
