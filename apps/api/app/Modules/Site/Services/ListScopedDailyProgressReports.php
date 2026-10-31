<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteDailyReportRepository;
use Illuminate\Support\Carbon;

/** Lists safe metadata for issued reports only within an authorized, current Contract scope. */
final readonly class ListScopedDailyProgressReports
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteDailyReportRepository $reports,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || ! $this->siteIsAvailable($contract)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $ownerCanRead = $account->company_id === $contract->ownerCompanyId
            && $this->access->allows($this->readRequest($account->id, $contract, AppointmentRequirement::None));
        $consultantCanRead = $account->company_id !== $contract->ownerCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows($this->readRequest($account->id, $contract, AppointmentRequirement::Execution));
        if (! $ownerCanRead && ! $consultantCanRead) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->reports->reportsForContract($contract->id) as $report) {
            if ($report->project_id !== $contract->projectId || $report->contract_id !== $contract->id
                || (int) $report->contract_business_version !== $contract->businessVersion || $report->state !== 'issued'
                || ! is_string($report->report_date) || ! is_string($report->submitted_at)) {
                continue;
            }
            $items[] = [
                'ref' => ['recordType' => 'daily-report', 'recordId' => $report->id, 'businessVersion' => (int) $report->business_version],
                'reportDate' => $report->report_date,
                'state' => 'issued',
                'submittedAt' => Carbon::parse($report->submitted_at)->toISOString(),
            ];
        }
        usort($items, static fn (array $left, array $right): int =>
            [$right['reportDate'], $right['submittedAt']] <=> [$left['reportDate'], $left['submittedAt']]
        );

        return ['status' => 'ready', 'items' => array_slice($items, 0, 5)];
    }

    private function readRequest(string $accountId, SiteContractSnapshot $contract, AppointmentRequirement $appointment): ScopedAccessRequest
    {
        return new ScopedAccessRequest(
            $accountId,
            'site.daily-report.read',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            $appointment,
            now(),
            phase: 'Execution',
            recordState: 'issued',
        );
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
