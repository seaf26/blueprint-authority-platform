<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Tender\Repositories\Contracts\TenderStatusRepository;
use Carbon\CarbonImmutable;
use DateTimeImmutable;
use DateTimeZone;

final readonly class ReadTenderStatus
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderStatusRepository $status,
        private ScopedAccessGrantService $grants,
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
        if ($actor->company_id === $package['owner_company_id'] && OwnerTenderCompanyType::accepts($actor->company->company_types)) {
            if (! $this->authorized($actor->id, $scope, $state, 'owner-procurement-manager')) {
                return ['status' => 'denied'];
            }
            $deadlines = $this->validatedDeadlines($package);
            if ($deadlines === null) {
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
                    'prequalification' => $this->date($deadlines['prequalification']),
                    'bid' => $this->date($deadlines['bid']), 'opening' => $this->date($deadlines['opening']),
                ],
                'pendingItems' => $projection['pendingItems'],
            ]];
        }

        // Owner request 18 Dec 2026: the director, company admin and contracts manager see their own company's
        // tender status too, not only the estimator.
        if (! in_array('Contractor', $actor->company->company_types, true)
            || (! $this->authorized($actor->id, $scope, $state, 'contractor-estimator')
                && ! $this->authorized($actor->id, $scope, $state, 'contractor-contracts-manager')
                && $this->grants->tenderSelfRegistrationUntil($actor->id) === null)) {
            return ['status' => 'denied'];
        }
        $deadlines = $this->validatedDeadlines($package);
        if ($deadlines === null) {
            return ['status' => 'unavailable'];
        }
        $projection = $this->status->contractorStatus($tenderId, $actor->company_id, $package['business_version']);
        if ($projection === null) {
            return ['status' => 'unavailable'];
        }

        $bidStatus = $projection['bidStatus'];
        if ($bidStatus !== 'submitted') {
            $bidWindowClosed = $state === 'closed'
                || $deadlines['bid']->lessThanOrEqualTo(CarbonImmutable::now('UTC'));
            $bidStatus = $bidWindowClosed ? 'no-bid' : 'not-submitted';
        }

        return ['status' => 'ready', 'data' => [
            'audience' => 'contractor', 'packageId' => $tenderId, 'projectId' => $package['project_id'],
            'stage' => $state,
            'packageBusinessVersion' => (int) $package['business_version'],
            'bidDeadlineVersion' => (int) $package['bid_deadline_version'],
            'bidDeadline' => $this->date($deadlines['bid']),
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

    private function parseDate(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || trim($value) === '') {
            return null;
        }

        $timezone = new DateTimeZone('UTC');
        foreach (['!Y-m-d H:i:s.u', '!Y-m-d H:i:s'] as $format) {
            $parsed = DateTimeImmutable::createFromFormat($format, $value, $timezone);
            $errors = DateTimeImmutable::getLastErrors();
            if ($parsed === false || ($errors !== false && ($errors['warning_count'] > 0 || $errors['error_count'] > 0))) {
                continue;
            }
            $expectedFormat = ltrim($format, '!');
            if ($parsed->format($expectedFormat) !== $value) {
                continue;
            }

            return CarbonImmutable::instance($parsed);
        }

        return null;
    }

    /**
     * @param  array<string,mixed>  $package
     * @return array{prequalification:CarbonImmutable,bid:CarbonImmutable,opening:CarbonImmutable}|null
     */
    private function validatedDeadlines(array $package): ?array
    {
        if (! in_array($package['stage'], ['draft', 'published', 'closed'], true)) {
            return null;
        }

        $prequalification = $this->parseDate($package['prequalification_deadline']);
        $bid = $this->parseDate($package['bid_deadline']);
        $opening = $this->parseDate($package['opening_deadline']);
        if ($prequalification === null || $bid === null || $opening === null) {
            return null;
        }

        return ['prequalification' => $prequalification, 'bid' => $bid, 'opening' => $opening];
    }

    private function date(CarbonImmutable $value): string
    {
        return $value->utc()->toISOString();
    }
}
