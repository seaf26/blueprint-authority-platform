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

/** Lists only the current author's recoverable drafts in the exact available Contract. */
final readonly class ListMyDailyProgressReportDrafts
{
    /** @var list<string> */
    private const AUTHOR_ROLES = ['contractor-site-engineer'];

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
        if ($account === null || ! $this->siteIsAvailable($contract)
            || $contract->awardedCompanyId !== $account->company_id || ! $this->authorized($account->id, $contract)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->reports->draftsForContractAuthor($contract->id, $account->id, $account->company_id) as $report) {
            if ($report->project_id !== $contract->projectId || $report->contract_id !== $contract->id
                || (int) $report->contract_business_version !== $contract->businessVersion || $report->state !== 'draft'
                || ! is_string($report->report_date)) {
                continue;
            }
            $items[] = [
                'ref' => ['recordType' => 'daily-report', 'recordId' => $report->id, 'businessVersion' => (int) $report->business_version],
                'reportDate' => $report->report_date,
                'state' => 'draft',
                'projectId' => $contract->projectId,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function authorized(string $accountId, SiteContractSnapshot $contract): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.daily-report.submit',
            ScopedGrantScope::contract($contract->projectId, $contract->id),
            AppointmentRequirement::None,
            now(),
            self::AUTHOR_ROLES,
            phase: 'Execution',
            recordState: 'draft',
        ));
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
