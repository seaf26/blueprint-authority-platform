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

final readonly class TenderTechnicalRecommendationWorkflow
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
        if ($configuration === null) {
            return ['status' => 'unavailable'];
        }
        $member = $this->isCommitteeMember($actor->id, $package->project_id, $tenderId, $configuration->id);
        $approver = DB::table('tender_evaluation_approval_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists()
            && $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.award.approve', ScopedGrantScope::tender($package->project_id, $tenderId), AppointmentRequirement::None, now(), null, phase: 'Tender', recordState: 'published')) !== [];
        if (! $member && ! $approver) {
            return ['status' => 'denied'];
        }
        $latest = DB::table('tender_technical_recommendations')->where('tender_package_id', $tenderId)->where('configuration_id', $configuration->id)->orderByDesc('recommendation_version')->first();
        $latestDecision = $latest === null ? null : DB::table('tender_technical_recommendation_decisions')->where('recommendation_id', $latest->id)->first();

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId, 'package_version' => (int) $package->business_version,
            'configuration_version' => (int) $configuration->business_version,
            'recommendation' => $latest === null ? null : $this->recommendationData($latest->id),
            'can_decide' => $approver && $latest !== null && $latestDecision === null && $latest->created_by_customer_account_id !== $actor->id,
        ]];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function create(User $user, string $tenderId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $tenderId, $commandId, $input): array {
            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published') {
                return ['status' => 'inaccessible'];
            }
            $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)
                ->where('package_business_version', $package->business_version)->orderByDesc('business_version')->first();
            if ($configuration === null || (int) $package->business_version !== $input['package_version']
                || (int) $configuration->business_version !== $input['configuration_version']
                || ! $this->isCommitteeMember($actor->id, $package->project_id, $tenderId, $configuration->id)) {
                return ['status' => 'denied'];
            }

            $normalizedItems = $this->resolveItems($actor->id, $tenderId, (string) $configuration->id, (int) $package->business_version, $input['items']);
            if ($normalizedItems === null) {
                return ['status' => 'invalid'];
            }
            $fingerprint = hash('sha256', json_encode(['tender' => $tenderId, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = DB::table('tender_technical_recommendations')->where('command_id', $commandId)->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint) && $prior->created_by_customer_account_id === $actor->id
                    ? ['status' => 'replayed', 'data' => $this->recommendationData($prior->id)]
                    : ['status' => 'retry-conflict'];
            }
            $latest = DB::table('tender_technical_recommendations')->where('tender_package_id', $tenderId)->where('configuration_id', $configuration->id)->orderByDesc('recommendation_version')->first();
            if ($latest !== null) {
                $latestDecision = DB::table('tender_technical_recommendation_decisions')->where('recommendation_id', $latest->id)->first();
                if ($latestDecision === null || $latestDecision->decision === 'approved') {
                    return ['status' => 'recommendation-pending-or-approved'];
                }
            }

            $id = (string) Str::uuid();
            $version = (int) ($latest->recommendation_version ?? 0) + 1;
            $at = now();
            DB::table('tender_technical_recommendations')->insert([
                'id' => $id, 'tender_package_id' => $tenderId, 'configuration_id' => $configuration->id,
                'created_by_customer_account_id' => $actor->id, 'package_business_version' => (int) $package->business_version,
                'configuration_business_version' => (int) $configuration->business_version, 'recommendation_version' => $version,
                'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            foreach ($normalizedItems as $item) {
                DB::table('tender_technical_recommendation_items')->insert($item + ['id' => (string) Str::uuid(), 'recommendation_id' => $id, 'created_at' => $at]);
            }
            $this->audit($package, $actor->id, 'tender.technical-recommendation.submit', ['recommendationId' => $id, 'version' => $version, 'itemCount' => count($normalizedItems)]);

            return ['status' => 'created', 'data' => $this->recommendationData($id)];
        }, 3);
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function decide(User $user, string $tenderId, string $recommendationId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($actor, $tenderId, $recommendationId, $commandId, $input): array {
            $package = DB::table('tender_packages')->where('id', $tenderId)->lockForUpdate()->first();
            if ($package === null || $package->state !== 'published') {
                return ['status' => 'inaccessible'];
            }
            $recommendation = DB::table('tender_technical_recommendations')->where('id', $recommendationId)->where('tender_package_id', $tenderId)->first();
            if ($recommendation === null) {
                return ['status' => 'inaccessible'];
            }
            $configuration = DB::table('tender_evaluation_configurations')->where('id', $recommendation->configuration_id)->first();
            if ($configuration === null || (int) $package->business_version !== $input['package_version']
                || (int) $recommendation->package_business_version !== $input['package_version']
                || (int) $configuration->business_version !== $input['configuration_version']
                || (int) $recommendation->configuration_business_version !== $input['configuration_version']) {
                return ['status' => 'stale'];
            }
            if ($recommendation->created_by_customer_account_id === $actor->id) {
                return ['status' => 'self-approval'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.award.approve', ScopedGrantScope::tender($package->project_id, $tenderId), AppointmentRequirement::None, now(), null, phase: 'Tender', recordState: 'published'));
            if ($roles === [] || ! DB::table('tender_evaluation_approval_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists()) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['tender' => $tenderId, 'recommendation' => $recommendationId, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = DB::table('tender_technical_recommendation_decisions')->where('command_id', $commandId)->first();
            if ($prior !== null) {
                return hash_equals($prior->command_fingerprint, $fingerprint) && $prior->decided_by_customer_account_id === $actor->id
                    ? ['status' => 'replayed', 'data' => ['status' => $prior->decision, 'award_created' => false]]
                    : ['status' => 'retry-conflict'];
            }
            if (DB::table('tender_technical_recommendation_decisions')->where('recommendation_id', $recommendationId)->exists()) {
                return ['status' => 'already-decided'];
            }
            $id = (string) Str::uuid();
            $at = now();
            DB::table('tender_technical_recommendation_decisions')->insert([
                'id' => $id, 'recommendation_id' => $recommendationId, 'decided_by_customer_account_id' => $actor->id,
                'role_reference' => $roles[0], 'decision' => $input['decision'], 'rationale' => $input['rationale'],
                'package_business_version' => (int) $package->business_version,
                'configuration_business_version' => (int) $configuration->business_version,
                'command_id' => $commandId, 'command_fingerprint' => $fingerprint, 'created_at' => $at,
            ]);
            $this->audit($package, $actor->id, 'tender.technical-recommendation.decide', ['recommendationId' => $recommendationId, 'decisionId' => $id, 'decision' => $input['decision']]);

            return ['status' => 'decided', 'data' => ['status' => $input['decision'], 'award_created' => false]];
        }, 3);
    }

    /**
     * @param  list<array{bid_id:string,bid_version:int,assessment_id:string,assessment_version:int,position:int,disposition:string,rationale:string}>  $items
     * @return list<array<string, mixed>>|null
     */
    private function resolveItems(string $accountId, string $tenderId, string $configurationId, int $packageVersion, array $items): ?array
    {
        if ($items === [] || count(array_filter($items, static fn (array $item): bool => $item['disposition'] === 'preferred')) !== 1) {
            return null;
        }
        $resolved = [];
        $seenBids = [];
        $seenPositions = [];
        foreach ($items as $item) {
            if (in_array($item['bid_id'], $seenBids, true) || in_array($item['position'], $seenPositions, true)) {
                return null;
            }
            $assessment = DB::table('tender_technical_assessments')->where('id', $item['assessment_id'])
                ->where('sealed_bid_id', $item['bid_id'])->where('configuration_id', $configurationId)
                ->where('assessor_customer_account_id', $accountId)->where('bid_business_version', $item['bid_version'])->first();
            if ($assessment === null || (int) $assessment->assessment_version !== $item['assessment_version']) {
                return null;
            }
            $bid = DB::table('tender_sealed_bids as bid')->leftJoin('tender_bid_revision_heads as head', 'head.base_bid_id', '=', 'bid.id')
                ->where('bid.id', $item['bid_id'])->where('bid.tender_package_id', $tenderId)
                ->first(['bid.*', 'head.current_business_version as revision_business_version']);
            if ($bid === null || (int) $bid->package_business_version !== $packageVersion
                || (int) ($bid->revision_business_version ?? $bid->business_version) !== $item['bid_version']) {
                return null;
            }
            $eligible = DB::table('tender_registrations as registration')
                ->join('tender_prequalification_attempts as attempt', 'attempt.registration_id', '=', 'registration.id')
                ->join('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
                ->where('registration.id', $bid->registration_id)->where('registration.state', 'registered')
                ->where('attempt.status', 'submitted')->where('decision.decision', 'Pass')
                ->whereNotExists(static fn ($query) => $query->selectRaw('1')->from('tender_prequalification_attempts as newer')->whereColumn('newer.registration_id', 'attempt.registration_id')->whereColumn('newer.attempt_number', '>', 'attempt.attempt_number'))
                ->exists();
            if (! $eligible) {
                return null;
            }
            $resolved[] = [
                'sealed_bid_id' => $bid->id, 'assessment_id' => $assessment->id,
                'bid_business_version' => (int) $bid->business_version,
                'assessment_version' => (int) $assessment->assessment_version,
                'position' => (int) $item['position'], 'disposition' => $item['disposition'], 'rationale' => trim($item['rationale']),
            ];
            $seenBids[] = $item['bid_id'];
            $seenPositions[] = $item['position'];
        }

        return $resolved;
    }

    private function isCommitteeMember(string $accountId, string $projectId, string $tenderId, string $configurationId): bool
    {
        return DB::table('tender_evaluation_committee_members')->where('configuration_id', $configurationId)->where('customer_account_id', $accountId)->exists()
            && $this->access->authorizedRoleIds(new ScopedAccessRequest($accountId, 'tender.evaluation.score', ScopedGrantScope::tender($projectId, $tenderId), AppointmentRequirement::None, now(), ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'], phase: 'Tender', recordState: 'published')) !== [];
    }

    /** @return array<string,mixed> */
    private function recommendationData(string $id): array
    {
        $recommendation = DB::table('tender_technical_recommendations')->where('id', $id)->first();
        $items = DB::table('tender_technical_recommendation_items')->where('recommendation_id', $id)->orderBy('position')->get()->map(static fn (object $item): array => [
            'bid_id' => $item->sealed_bid_id, 'bid_version' => (int) $item->bid_business_version,
            'assessment_id' => $item->assessment_id, 'assessment_version' => (int) $item->assessment_version,
            'position' => (int) $item->position, 'disposition' => $item->disposition, 'rationale' => $item->rationale,
        ])->all();
        $decision = DB::table('tender_technical_recommendation_decisions')->where('recommendation_id', $id)->first();

        return [
            'recommendation_id' => $id, 'recommendation_version' => (int) $recommendation->recommendation_version,
            'package_version' => (int) $recommendation->package_business_version,
            'configuration_version' => (int) $recommendation->configuration_business_version,
            'status' => $decision->decision ?? 'pending-approval', 'items' => $items,
            'decision_rationale' => $decision?->rationale, 'decided_at' => $decision?->created_at,
            'award_created' => false,
        ];
    }

    /** @param array<string, mixed> $metadata */
    private function audit(object $package, string $actorId, string $action, array $metadata): void
    {
        DB::table('tender_package_audits')->insert([
            'id' => (string) Str::uuid(), 'action' => $action, 'actor_customer_account_id' => $actorId,
            'company_id' => $package->owner_company_id, 'project_id' => $package->project_id,
            'tender_package_id' => $package->id, 'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => now(), 'created_at' => now(),
        ]);
    }
}
