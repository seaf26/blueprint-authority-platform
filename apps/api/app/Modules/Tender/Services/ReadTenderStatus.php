<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use Carbon\CarbonImmutable;
use Throwable;

final readonly class ReadTenderStatus
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderStatusRepository $status,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return ['status' => 'denied'];
        }
        $package = $this->status->packageStatus($tenderId);
        if ($package === null) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
        $state = $package['stage'];
        if ($actor->company_id === $package['owner_company_id']
            && array_intersect(['Owner', 'Client'], $actor->company->company_types) !== []) {
            if (! $this->authorized($actor->id, $scope, $state, 'owner-procurement-manager')) {
                return ['status' => 'denied'];
            }
            if (! $this->sourcesAvailable($package)) {
                return ['status' => 'unavailable'];
            }
            $projection = $this->status->ownerStatus($tenderId, $package['business_version']);
            if ($projection === null) {
                return ['status' => 'unavailable'];
            }

            return ['status' => 'ready', 'data' => [
                'audience' => 'owner', 'packageId' => $tenderId, 'projectId' => $package['project_id'], 'stage' => $state,
                'packageBusinessVersion' => (int) $package['business_version'],
                'bidDeadlineVersion' => (int) $package['bid_deadline_version'],
                'counts' => [
                    'registered' => $projection['registered'], 'qualified' => $projection['qualified'],
                    'disqualified' => $projection['disqualified'], 'bidSubmitted' => $projection['bidSubmitted'],
                    'noBidQualified' => $projection['noBidQualified'],
                ],
                'deadlines' => [
                    'prequalification' => $this->date($package['prequalification_deadline']),
                    'bid' => $this->date($package['bid_deadline']), 'opening' => $this->date($package['opening_deadline']),
                ],
                'pendingItems' => $projection['pendingItems'],
            ]];
        }

        if (! in_array('Contractor', $actor->company->company_types, true)
            || ! $this->authorized($actor->id, $scope, $state, 'contractor-estimator')) {
            return ['status' => 'denied'];
        }
        if (! $this->sourcesAvailable($package)) {
            return ['status' => 'unavailable'];
        }
        $projection = $this->status->contractorStatus($tenderId, $actor->company_id, $package['business_version']);
        if ($projection === null) {
            return ['status' => 'unavailable'];
        }

        $bidStatus = $projection['bidStatus'];
        if ($bidStatus !== 'submitted') {
            $bidWindowClosed = $state === 'closed'
                || CarbonImmutable::parse($package['bid_deadline'], 'UTC')->utc()->lessThanOrEqualTo(CarbonImmutable::now('UTC'));
            $bidStatus = $bidWindowClosed ? 'no-bid' : 'not-submitted';
        }

        return ['status' => 'ready', 'data' => [
            'audience' => 'contractor', 'packageId' => $tenderId, 'projectId' => $package['project_id'],
            'stage' => $state,
            'packageBusinessVersion' => (int) $package['business_version'],
            'bidDeadlineVersion' => (int) $package['bid_deadline_version'],
            'bidDeadline' => $this->date($package['bid_deadline']),
            'registration' => $projection['registration'], 'qualification' => $projection['qualification'],
            'acknowledgedAddendumNumbers' => $projection['acknowledgedAddendumNumbers'],
            'bidStatus' => $bidStatus, 'clarificationIds' => $projection['clarificationIds'],
        ]];
    }

    private function authorized(string $accountId, ScopedGrantScope $scope, string $state, string $role): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId, 'tender.status.read', $scope, AppointmentRequirement::None, now(), [$role],
            phase: 'Tender', recordState: $state,
        ));
    }

    private function validDate(mixed $value): bool
    {
        if (! is_string($value) || trim($value) === '') {
            return false;
        }
        try {
            CarbonImmutable::parse($value);

            return true;
        } catch (Throwable) {
            return false;
        }
    }

    /** @param array<string,mixed> $package */
    private function sourcesAvailable(array $package): bool
    {
        return in_array($package['stage'], ['draft', 'published', 'closed'], true)
            && $this->validDate($package['prequalification_deadline'])
            && $this->validDate($package['bid_deadline'])
            && $this->validDate($package['opening_deadline']);
    }

    private function date(string $value): string
    {
        return CarbonImmutable::parse($value)->utc()->toISOString();
    }
}
