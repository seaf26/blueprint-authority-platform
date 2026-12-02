<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

final readonly class ReadTenderEvaluationConfigurationWorkspace
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = DB::table('tender_packages')->where('id', $tenderId)->where('state', 'published')->first();
        if ($package === null || $package->owner_company_id !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender($package->project_id, $tenderId);
        $managerRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.evaluation.configure', $scope, AppointmentRequirement::None, now(),
            ['owner-procurement-manager'], phase: 'Tender', recordState: 'published',
        ));
        if ($managerRoles === []) {
            return ['status' => 'denied'];
        }

        $latestConfigurationVersion = (int) (DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)->max('business_version') ?? 0);
        $configuration = DB::table('tender_evaluation_configurations')
            ->where('tender_package_id', $tenderId)->where('package_business_version', $package->business_version)
            ->orderByDesc('business_version')->first();
        $configurationData = null;
        if ($configuration !== null) {
            $configurationData = [
                'id' => $configuration->id,
                'version' => (int) $configuration->business_version,
                'package_version' => (int) $configuration->package_business_version,
                'amendment_allowed' => (bool) $configuration->amendment_allowed,
                'alternative_minimum_assessments' => $configuration->alternative_minimum_assessments === null ? null : (int) $configuration->alternative_minimum_assessments,
                'alternative_decision_authority_account_id' => $configuration->alternative_decision_authority_account_id,
                'technical_pass_mark_percentage' => $configuration->technical_pass_mark_percentage === null ? null : (float) $configuration->technical_pass_mark_percentage,
                'criteria_addendum_id' => $configuration->criteria_addendum_id,
                'criteria' => DB::table('tender_evaluation_criteria')->where('configuration_id', $configuration->id)
                    ->orderBy('criterion_key')->get()
                    ->map(static fn (object $criterion): array => [
                        'criterion_id' => $criterion->criterion_key, 'category' => $criterion->category,
                        'label' => $criterion->label, 'label_ar' => $criterion->label_ar,
                        'weight' => (float) $criterion->weight, 'minimum_score' => (float) $criterion->minimum_score,
                        'maximum_score' => (float) $criterion->maximum_score,
                        'evidence_required' => (bool) $criterion->evidence_required,
                    ])->all(),
                'committee_account_ids' => DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)
                    ->orderBy('customer_account_id')->pluck('customer_account_id')->all(),
                'approval_account_ids' => DB::table('tender_evaluation_approval_members')->where('configuration_id', $configuration->id)
                    ->orderBy('customer_account_id')->pluck('customer_account_id')->all(),
            ];
        }

        $committeeCandidates = $this->candidates(
            $package->owner_company_id, $package->project_id, $tenderId, $scope,
            'tender.evaluation.score', ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'],
            includeOtherCompanies: true,
        );
        $approvalCandidates = $this->candidates(
            $package->owner_company_id, $package->project_id, $tenderId, $scope,
            'tender.award.approve', ['owner-ceo', 'owner-procurement-manager'],
        );
        $publishedAddenda = DB::table('tender_addenda')->where('tender_package_id', $tenderId)
            ->orderBy('number')->orderBy('business_version')->get(['number', 'business_version'])
            ->map(static fn (object $addendum): array => ['number' => (int) $addendum->number, 'business_version' => (int) $addendum->business_version])->all();

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId,
            'project_id' => $package->project_id,
            'package_version' => (int) $package->business_version,
            'package_record_version' => (int) $package->record_version,
            'expected_version' => $latestConfigurationVersion,
            'configuration' => $configurationData,
            'committee_candidates' => $committeeCandidates,
            'approval_candidates' => $approvalCandidates,
            'published_addenda' => $publishedAddenda,
        ]];
    }

    /**
     * @param  list<string>  $roles
     * @return list<array{account_id:string,label:string,role_reference:string}>
     */
    private function candidates(string $companyId, string $projectId, string $tenderId, ScopedGrantScope $scope, string $permission, array $roles, bool $includeOtherCompanies = false): array
    {
        $ids = $includeOtherCompanies
            ? $this->access->candidateCustomerAccountIdsForTenderActionAcrossCompanies($projectId, $tenderId, $permission, $roles, now())
            : $this->access->candidateCustomerAccountIdsForTenderAction($companyId, $projectId, $tenderId, $permission, $roles, now());
        $eligible = [];
        foreach ($ids as $id) {
            $account = $this->authority->activeCustomerAccountForId($id);
            if ($account === null || (! $includeOtherCompanies && $account->company_id !== $companyId)
                || ($includeOtherCompanies && $account->company_id !== $companyId
                    && ! in_array('Consultant', $account->company->company_types ?? [], true))) {
                continue;
            }
            $authorizedRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $id, $permission, $scope, AppointmentRequirement::None, now(), $roles,
                phase: 'Tender', recordState: 'published',
            ));
            if ($authorizedRoles !== []) {
                $eligible[] = ['account_id' => $id, 'label' => $account->label, 'role_reference' => $authorizedRoles[0]];
            }
        }

        return $eligible;
    }
}
