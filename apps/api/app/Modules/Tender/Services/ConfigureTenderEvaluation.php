<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use App\Modules\Tender\Repositories\Contracts\TenderEvaluationRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ConfigureTenderEvaluation
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private TenderEvaluationRepository $evaluations, private ProjectNotifications $notifications) {}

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
        if (array_diff(array_keys($input), ['command_id', 'expected_version', 'package_version', 'criteria', 'amendment_allowed', 'committee_account_ids', 'approval_account_ids', 'alternative_minimum_assessments', 'alternative_decision_authority_account_id', 'technical_pass_mark_percentage']) !== []) {
            return ['status' => 'invalid-configuration'];
        }
        $criteria = $this->normalizeCriteria($input['criteria'] ?? []);
        $committeeIds = $input['committee_account_ids'] ?? [];
        $approverIds = $input['approval_account_ids'] ?? [];
        $alternativeMinimum = $input['alternative_minimum_assessments'] ?? null;
        $alternativeAuthority = $input['alternative_decision_authority_account_id'] ?? null;
        $passMark = $input['technical_pass_mark_percentage'] ?? null;
        if ($criteria === null || ! $this->validAccounts($committeeIds, $approverIds)
            || ($alternativeMinimum !== null && (! is_int($alternativeMinimum) || $alternativeMinimum < 1 || $alternativeMinimum > count($committeeIds)))
            || ($alternativeAuthority !== null && (! is_string($alternativeAuthority) || ! in_array($alternativeAuthority, $committeeIds, true)))
            || ($passMark !== null && (! is_numeric($passMark) || $passMark < 0 || $passMark > 100))) {
            return ['status' => 'invalid-configuration'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input, $criteria, $committeeIds, $approverIds, $alternativeMinimum, $alternativeAuthority, $passMark): array {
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
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.evaluation.configure', $scope, AppointmentRequirement::None, now(), ['owner-procurement-manager'], phase: 'Tender', recordState: 'published'));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            if ((int) $package['business_version'] !== $input['package_version']) {
                return ['status' => 'version-conflict'];
            }

            $committee = $this->authorizedMembers($committeeIds, 'tender.evaluation.score', $scope, ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director']);
            $approvers = $this->authorizedMembers($approverIds, 'tender.award.approve', $scope, null);
            if ($committee === null || $approvers === null) {
                return ['status' => 'invalid-configuration'];
            }
            $current = $this->evaluations->latestConfigurationForUpdate($tenderId);
            $version = $current === null ? 0 : (int) $current['business_version'];
            $fingerprint = hash('sha256', json_encode(['tender_id' => $tenderId, 'expected_version' => $input['expected_version'], 'package_version' => $input['package_version'], 'amendment_allowed' => $input['amendment_allowed'], 'criteria' => $criteria, 'committee' => $committee, 'approvers' => $approvers, 'alternative_minimum_assessments' => $alternativeMinimum, 'alternative_decision_authority_account_id' => $alternativeAuthority, 'technical_pass_mark_percentage' => $passMark], JSON_THROW_ON_ERROR));
            $prior = $this->evaluations->configurationForCommandForUpdate($input['command_id']);
            if ($prior !== null) {
                return hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'data' => ['id' => $prior['id'], 'version' => (int) $prior['business_version'], 'package_version' => (int) $prior['package_business_version'], 'amendment_allowed' => (bool) $prior['amendment_allowed'], 'criteria' => $prior['criteria'], 'committee_account_ids' => $prior['committee_account_ids'], 'approval_account_ids' => $prior['approval_account_ids'], 'alternative_minimum_assessments' => $prior['alternative_minimum_assessments'] === null ? null : (int) $prior['alternative_minimum_assessments'], 'alternative_decision_authority_account_id' => $prior['alternative_decision_authority_account_id'], 'technical_pass_mark_percentage' => $prior['technical_pass_mark_percentage'] === null ? null : (float) $prior['technical_pass_mark_percentage']]]
                    : ['status' => 'retry-conflict'];
            }
            if ($input['expected_version'] !== $version) {
                return ['status' => 'version-conflict'];
            }

            $eventId = (string) Str::uuid();
            $data = $this->evaluations->appendConfiguration([
                'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $package['owner_company_id'],
                'package_version' => (int) $package['business_version'], 'version' => $version + 1, 'command_id' => $input['command_id'],
                'event_id' => $eventId,
                'amendment_allowed' => $input['amendment_allowed'],
                'alternative_minimum_assessments' => $alternativeMinimum,
                'alternative_decision_authority_account_id' => $alternativeAuthority,
                'technical_pass_mark_percentage' => $passMark,
                'fingerprint' => $fingerprint, 'actor_id' => $actor->id, 'role_reference' => $roles[0],
            ], $criteria, $committee, $approvers);
            foreach ($committee as $member) {
                $this->notifications->recordIfCurrent($eventId, $package['project_id'], $member['customer_account_id'], TenderEvaluationConfigurationNoticeResolver::SOURCE_TYPE, $data['id'], $version + 1);
            }

            return ['status' => 'created', 'data' => $data];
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
                || (float) $criterion['minimum_score'] >= (float) $criterion['maximum_score']
                || ! is_bool($criterion['evidence_required'] ?? null)) {
                return null;
            }
            $ids[] = $criterion['criterion_id'];
            $totalWeight += (float) $criterion['weight'];
        }

        return $totalWeight > 0 ? $criteria : null;
    }

    /**
     * @param  list<string>  $committeeIds
     * @param  list<string>  $approverIds
     */
    private function validAccounts(array $committeeIds, array $approverIds): bool
    {
        return $committeeIds !== [] && $approverIds !== [] && count($committeeIds) === count(array_unique($committeeIds)) && count($approverIds) === count(array_unique($approverIds));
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
            $account = $this->authority->activeCustomerAccountForId($accountId);
            if ($account === null) {
                return null;
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest($accountId, $permission, $scope, AppointmentRequirement::None, now(), $allowedRoles, phase: 'Tender', recordState: 'published'));
            if ($roles === []) {
                return null;
            }
            $members[] = ['customer_account_id' => $accountId, 'role_reference' => $roles[0]];
        }
        usort($members, static fn (array $left, array $right): int => $left['customer_account_id'] <=> $right['customer_account_id']);

        return $members;
    }
}
