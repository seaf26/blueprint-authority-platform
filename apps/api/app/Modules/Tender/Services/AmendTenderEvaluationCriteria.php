<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderEvaluationRepository;
use Illuminate\Support\Facades\DB;

final readonly class AmendTenderEvaluationCriteria
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderEvaluationRepository $evaluations,
    ) {}

    /**
     * @param  array<string,mixed>  $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $criteria = $this->normalizeCriteria($input['criteria'] ?? []);
        if ($criteria === null) {
            return ['status' => 'invalid-configuration'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input, $criteria): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->evaluations->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, 'tender.evaluation.configure', $scope, AppointmentRequirement::None, now(),
                ['owner-procurement-manager'], phase: 'Tender', recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            if ((int) $package['business_version'] !== $input['package_version']) {
                return ['status' => 'stale'];
            }

            $current = $this->evaluations->latestConfigurationForUpdate($tenderId);
            if ($current === null) {
                return ['status' => 'configuration-missing'];
            }
            if (! (bool) $current['amendment_allowed']) {
                return ['status' => 'amendment-disabled'];
            }
            $addendum = DB::table('tender_addenda')->where('tender_package_id', $tenderId)
                ->where('number', $input['addendum_number'])->where('business_version', $input['addendum_version'])
                ->lockForUpdate()->first(['id', 'business_version']);
            if ($addendum === null) {
                return ['status' => 'addendum-required'];
            }

            $fingerprint = hash('sha256', json_encode([
                'tender_id' => $tenderId, 'actor_id' => $actor->id,
                'expected_configuration_version' => $input['expected_configuration_version'], 'package_version' => $input['package_version'],
                'addendum_id' => $addendum->id, 'addendum_version' => $input['addendum_version'], 'criteria' => $criteria,
            ], JSON_THROW_ON_ERROR));
            $prior = $this->evaluations->configurationForCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                return $prior['configured_by_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'data' => ['id' => $prior['id'], 'version' => (int) $prior['business_version'], 'package_version' => (int) $prior['package_business_version'], 'criteria_addendum_id' => $prior['criteria_addendum_id']]]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $current['business_version'] !== $input['expected_configuration_version']
                || (int) $current['package_business_version'] !== (int) $package['business_version']) {
                return ['status' => 'stale'];
            }

            $committee = $this->authorizedMembers($current['committee_account_ids'], 'tender.evaluation.score', $scope, ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director']);
            $approvers = $this->authorizedMembers($current['approval_account_ids'], 'tender.award.approve', $scope, null);
            if ($committee === null || $approvers === null) {
                return ['status' => 'configuration-authority-stale'];
            }
            $audience = DB::table('tender_registrations')->where('tender_package_id', $tenderId)->where('state', 'registered')->orderBy('company_id')->pluck('company_id')->all();

            return ['status' => 'amended', 'data' => $this->evaluations->appendConfiguration([
                'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $package['owner_company_id'],
                'package_version' => (int) $package['business_version'], 'version' => (int) $current['business_version'] + 1,
                'amendment_allowed' => true, 'criteria_addendum_id' => $addendum->id,
                'alternative_minimum_assessments' => $current['alternative_minimum_assessments'],
                'alternative_decision_authority_account_id' => $current['alternative_decision_authority_account_id'],
                'technical_pass_mark_percentage' => $current['technical_pass_mark_percentage'] ?? null,
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'actor_id' => $actor->id,
                'role_reference' => $roles[0], 'action' => 'tender.evaluation.criteria-amend',
                'transition' => 'tender.evaluation.criteria-amend', 'audience_company_ids' => $audience,
            ], $criteria, $committee, $approvers)];
        }, 3);
    }

    /**
     * @param  list<array<string,mixed>>  $criteria
     * @return list<array<string,mixed>>|null
     */
    private function normalizeCriteria(array $criteria): ?array
    {
        if ($criteria === []) {
            return null;
        }
        $ids = [];
        $totalWeight = 0.0;
        foreach ($criteria as $criterion) {
            if (array_diff(array_keys($criterion), ['criterion_id', 'category', 'label', 'label_ar', 'weight', 'minimum_score', 'maximum_score', 'evidence_required']) !== []
                || ! is_string($criterion['criterion_id'] ?? null) || trim($criterion['criterion_id']) === '' || in_array($criterion['criterion_id'], $ids, true)
                || ($criterion['category'] ?? null) !== 'technical'
                || ! is_string($criterion['label'] ?? null) || trim($criterion['label']) === ''
                || (isset($criterion['label_ar']) && (! is_string($criterion['label_ar']) || trim($criterion['label_ar']) === ''))
                || ! is_numeric($criterion['weight'] ?? null) || (float) $criterion['weight'] < 0 || (float) $criterion['weight'] > 100
                || ! is_numeric($criterion['minimum_score'] ?? null) || ! is_numeric($criterion['maximum_score'] ?? null)
                || (float) $criterion['minimum_score'] >= (float) $criterion['maximum_score'] || ! is_bool($criterion['evidence_required'] ?? null)) {
                return null;
            }
            $ids[] = $criterion['criterion_id'];
            $totalWeight += (float) $criterion['weight'];
        }

        return $totalWeight > 0 ? $criteria : null;
    }

    /**
     * @param  list<string>  $accountIds
     * @param  list<string>|null  $allowedRoles
     * @return list<array<string,string>>|null
     */
    private function authorizedMembers(array $accountIds, string $permission, ScopedGrantScope $scope, ?array $allowedRoles): ?array
    {
        $members = [];
        foreach ($accountIds as $accountId) {
            if ($this->authority->activeCustomerAccountForId($accountId) === null) {
                return null;
            }
            $memberRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest($accountId, $permission, $scope, AppointmentRequirement::None, now(), $allowedRoles, phase: 'Tender', recordState: 'published'));
            if ($memberRoles === []) {
                return null;
            }
            $members[] = ['customer_account_id' => $accountId, 'role_reference' => $memberRoles[0]];
        }
        usort($members, static fn (array $left, array $right): int => $left['customer_account_id'] <=> $right['customer_account_id']);

        return $members;
    }
}
