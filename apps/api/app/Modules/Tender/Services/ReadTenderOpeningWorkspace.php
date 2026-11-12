<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderOpeningRepository;
use Carbon\CarbonImmutable;

final readonly class ReadTenderOpeningWorkspace
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderOpeningRepository $openings,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = $this->openings->packageForUpdate($tenderId);
        if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
        $role = null;
        foreach ([
            ['tender.opening.configure', ['owner-procurement-manager']],
            ['tender.opening.attend', ['owner-tender-committee-member']],
            ['tender.bid.open', ['owner-tender-committee-chair']],
        ] as [$permission, $roles]) {
            $authorized = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id, $permission, $scope, AppointmentRequirement::None, now(), $roles,
                phase: 'Tender', recordState: 'published',
            ));
            if ($authorized !== []) {
                $role = $authorized[0];
                break;
            }
        }
        if ($role === null) {
            return ['status' => 'denied'];
        }

        $configuration = $this->openings->latestConfigurationForRead($tenderId);
        $openingAt = $configuration['opening_at'] ?? $package['opening_at'];
        $now = now('UTC');
        $timeReached = $openingAt !== null && ! $now->lt(CarbonImmutable::parse($openingAt, 'UTC')->utc());
        $members = $configuration === null ? [] : $this->openings->membersForConfiguration($configuration['id']);
        $eligibleMembers = [];
        if ($role === 'owner-procurement-manager') {
            $candidateIds = $this->access->candidateCustomerAccountIdsForTenderAction(
                $actor->company_id,
                $package['project_id'],
                $tenderId,
                'tender.opening.attend',
                ['owner-tender-committee-chair', 'owner-tender-committee-member'],
                now(),
            );
            foreach ($candidateIds as $candidateId) {
                $candidate = $this->authority->activeCustomerAccountForId($candidateId);
                if ($candidate === null || $candidate->company_id !== $package['owner_company_id']) {
                    continue;
                }
                $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
                $memberRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                    $candidateId, 'tender.opening.attend', $scope, AppointmentRequirement::None, now(),
                    ['owner-tender-committee-member'], phase: 'Tender', recordState: 'published',
                ));
                $chairRoles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                    $candidateId, 'tender.opening.attend', $scope, AppointmentRequirement::None, now(),
                    ['owner-tender-committee-chair'], phase: 'Tender', recordState: 'published',
                ));
                $chairCanOpen = $chairRoles !== [] && $this->access->allows(new ScopedAccessRequest(
                    $candidateId, 'tender.bid.open', $scope, AppointmentRequirement::None, now(),
                    ['owner-tender-committee-chair'], phase: 'Tender', recordState: 'published',
                ));
                if (! $chairCanOpen && $memberRoles === []) {
                    continue;
                }
                $eligibleMembers[] = [
                    'account_id' => $candidateId,
                    'label' => $candidate->label,
                    'role_reference' => $chairCanOpen ? 'owner-tender-committee-chair' : 'owner-tender-committee-member',
                ];
            }
        }
        $presentCount = count(array_filter($members, static fn (array $member): bool => $member['checked_in']));
        $required = $configuration === null ? null : (int) $configuration['required_attendance'];
        $blockers = [];
        if ($configuration === null) {
            $blockers[] = 'committee-configuration-missing';
        }
        if ($openingAt !== null && $package['bid_deadline'] !== null
            && ! CarbonImmutable::parse($openingAt, 'UTC')->utc()->greaterThan(CarbonImmutable::parse($package['bid_deadline'], 'UTC')->utc())) {
            $blockers[] = 'opening-before-current-bid-deadline';
        }
        if (! $timeReached) {
            $blockers[] = 'scheduled-time-not-reached';
        }
        if ($configuration !== null && $required !== null && $presentCount < $required) {
            $blockers[] = 'attendance-threshold-not-met';
        }
        $blockers[] = 'financial-envelope-protection-unvalidated';

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId,
            'project_id' => $package['project_id'],
            'viewer_account_id' => $actor->id,
            'configuration' => $configuration === null ? null : [
                'id' => $configuration['id'], 'version' => (int) $configuration['business_version'],
                'chair_account_id' => $configuration['chair_customer_account_id'],
                'opening_at' => CarbonImmutable::parse($configuration['opening_at'], 'UTC')->toISOString(),
                'required_attendance' => $required, 'member_count' => count($members), 'members' => $members,
            ],
            'eligible_members' => $eligibleMembers,
            'attendance' => ['present_count' => $presentCount, 'required_count' => $required],
            'readiness' => ['can_open' => false, 'time_reached' => $timeReached, 'quorum_met' => $configuration !== null && $required !== null && $presentCount >= $required, 'blockers' => $blockers],
            'financial_envelope_protection' => 'unvalidated',
            'viewer_role' => $role,
        ]];
    }
}
