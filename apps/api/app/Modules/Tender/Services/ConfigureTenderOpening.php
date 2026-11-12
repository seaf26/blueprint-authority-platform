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
use Illuminate\Support\Facades\DB;

final readonly class ConfigureTenderOpening
{
    private const MEMBER_ROLE_IDS = ['owner-tender-committee-chair', 'owner-tender-committee-member'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderOpeningRepository $openings,
    ) {}

    /** @param array{command_id:string,expected_version:int,chair_account_id:string,member_account_ids:list<string>,required_attendance:int,opening_at:string} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }

        $memberIds = array_values(array_unique($input['member_account_ids']));
        sort($memberIds);
        if (count($memberIds) !== count($input['member_account_ids']) || ! in_array($input['chair_account_id'], $memberIds, true)
            || $input['required_attendance'] < 1 || $input['required_attendance'] > count($memberIds)) {
            return ['status' => 'invalid-committee'];
        }

        try {
            $openingAt = CarbonImmutable::parse($input['opening_at'])->utc();
        } catch (\Throwable) {
            return ['status' => 'invalid-schedule'];
        }
        if (! $openingAt->isFuture()) {
            return ['status' => 'invalid-schedule'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $input, $memberIds, $openingAt): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->openings->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
            $role = $this->authorizedRole($actor->id, 'tender.opening.configure', $scope, ['owner-procurement-manager']);
            if ($role === null) {
                return ['status' => 'denied'];
            }
            if ($package['bid_deadline'] === null || ! $openingAt->greaterThan(CarbonImmutable::parse($package['bid_deadline'], 'UTC')->utc())) {
                return ['status' => 'invalid-schedule'];
            }

            $members = [];
            foreach ($memberIds as $accountId) {
                $candidate = $this->authority->activeCustomerAccountForId($accountId);
                if ($candidate === null || $candidate->company_id !== $package['owner_company_id']) {
                    return ['status' => 'invalid-committee'];
                }
                $roles = $this->authorizedRoleIds($accountId, 'tender.opening.attend', $scope, self::MEMBER_ROLE_IDS);
                if ($roles === []) {
                    return ['status' => 'invalid-committee'];
                }
                $memberRole = in_array('owner-tender-committee-member', $roles, true)
                    ? 'owner-tender-committee-member' : 'owner-tender-committee-chair';
                if ($accountId === $input['chair_account_id']) {
                    $chairRoles = $this->authorizedRoleIds($accountId, 'tender.bid.open', $scope, ['owner-tender-committee-chair']);
                    if ($chairRoles === []) {
                        return ['status' => 'invalid-committee'];
                    }
                    $memberRole = 'owner-tender-committee-chair';
                } elseif ($memberRole === 'owner-tender-committee-chair'
                    && $this->authorizedRoleIds($accountId, 'tender.bid.open', $scope, ['owner-tender-committee-chair']) === []) {
                    return ['status' => 'invalid-committee'];
                }
                $members[] = ['customer_account_id' => $accountId, 'role_reference' => $memberRole];
            }

            $existing = $this->openings->configurationForCommandForUpdate($input['command_id']);
            $fingerprint = hash('sha256', json_encode([
                'tender_id' => $tenderId, 'expected_version' => $input['expected_version'],
                'chair_account_id' => $input['chair_account_id'], 'member_account_ids' => $memberIds,
                'required_attendance' => $input['required_attendance'], 'opening_at' => $openingAt->toISOString(),
            ], JSON_THROW_ON_ERROR));
            if ($existing !== null) {
                return hash_equals($existing['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'data' => $this->replay($existing, $memberIds)]
                    : ['status' => 'retry-conflict'];
            }

            $latest = $this->openings->latestConfigurationForUpdate($tenderId);
            $currentVersion = $latest === null ? 0 : (int) $latest['business_version'];
            if ($input['expected_version'] !== $currentVersion) {
                return ['status' => 'version-conflict', 'current_version' => $currentVersion];
            }

            $data = $this->openings->appendConfiguration([
                'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'company_id' => $package['owner_company_id'],
                'version' => $currentVersion + 1, 'command_id' => $input['command_id'], 'fingerprint' => $fingerprint,
                'chair_account_id' => $input['chair_account_id'], 'required_attendance' => $input['required_attendance'],
                'opening_at' => $openingAt->format('Y-m-d H:i:s'), 'actor_id' => $actor->id, 'role_reference' => $role,
            ], $members);
            $data['member_count'] = count($members);

            return ['status' => 'created', 'data' => $data];
        }, 3);
    }

    /** @param list<string> $allowedRoles
     * @return list<string>
     */
    private function authorizedRoleIds(string $accountId, string $permission, ScopedGrantScope $scope, array $allowedRoles): array
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $accountId, $permission, $scope, AppointmentRequirement::None, now(), $allowedRoles,
            phase: 'Tender', recordState: 'published',
        ));
    }

    /** @param list<string> $allowedRoles */
    private function authorizedRole(string $accountId, string $permission, ScopedGrantScope $scope, array $allowedRoles): ?string
    {
        return $this->authorizedRoleIds($accountId, $permission, $scope, $allowedRoles)[0] ?? null;
    }

    /** @param list<string> $memberIds
     * @return array<string,mixed>
     */
    /** @param array{id:string,business_version:int|string,chair_customer_account_id:string,required_attendance:int|string,opening_at:string} $existing
     * @param  list<string>  $memberIds
     * @return array<string,mixed>
     */
    private function replay(array $existing, array $memberIds): array
    {
        return [
            'id' => $existing['id'], 'version' => (int) $existing['business_version'],
            'chair_account_id' => $existing['chair_customer_account_id'], 'member_account_ids' => $memberIds,
            'member_count' => count($memberIds), 'required_attendance' => (int) $existing['required_attendance'], 'opening_at' => $existing['opening_at'],
        ];
    }
}
