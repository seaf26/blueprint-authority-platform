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

final readonly class CheckInTenderOpening
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderOpeningRepository $openings,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId, string $commandId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($account, $user, $tenderId, $commandId): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $account = $currentAccount;

            $package = $this->openings->packageForUpdate($tenderId);
            $configuration = $this->openings->latestConfigurationForUpdate($tenderId);
            if ($package === null || $configuration === null || $package['state'] !== 'published'
                || $package['owner_company_id'] !== $account->company_id) {
                return ['status' => 'inaccessible'];
            }
            $membership = $this->openings->memberForConfiguration($configuration['id'], $account->id);
            if ($membership === null) {
                return ['status' => 'denied'];
            }

            $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $account->id, 'tender.opening.attend', $scope, AppointmentRequirement::None, now(),
                [$membership['role_reference']], phase: 'Tender', recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            if ($membership['role_reference'] === 'owner-tender-committee-chair'
                && $this->access->authorizedRoleIds(new ScopedAccessRequest(
                    $account->id, 'tender.bid.open', $scope, AppointmentRequirement::None, now(),
                    ['owner-tender-committee-chair'], phase: 'Tender', recordState: 'published',
                )) === []) {
                return ['status' => 'denied'];
            }

            $openingAt = CarbonImmutable::parse($configuration['opening_at'], 'UTC')->utc();
            if (now('UTC')->lt($openingAt)) {
                return ['status' => 'not-scheduled'];
            }
            $fingerprint = hash('sha256', implode('|', [$tenderId, $configuration['id'], $account->id]));
            $existingCommand = $this->openings->attendanceForCommandForUpdate($commandId);
            if ($existingCommand !== null) {
                return hash_equals($existingCommand['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'data' => [
                        'status' => 'checked-in', 'role_reference' => $existingCommand['role_reference'],
                        'checked_in_at' => CarbonImmutable::parse($existingCommand['checked_in_at'], 'UTC')->toISOString(),
                    ]]
                    : ['status' => 'retry-conflict'];
            }
            if ($this->openings->attendanceForMemberForUpdate($configuration['id'], $account->id) !== null) {
                return ['status' => 'already-attended'];
            }

            $data = $this->openings->recordAttendance([
                'configuration_id' => $configuration['id'], 'tender_id' => $tenderId,
                'account_id' => $account->id, 'user_id' => (int) $user->getAuthIdentifier(),
                'role_reference' => $membership['role_reference'], 'command_id' => $commandId,
                'fingerprint' => $fingerprint, 'company_id' => $package['owner_company_id'],
                'project_id' => $package['project_id'],
            ]);

            return ['status' => 'created', 'data' => $data];
        }, 3);
    }
}
