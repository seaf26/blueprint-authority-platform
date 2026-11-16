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

/** Produces a storage-free report projection for current issued readers or its exact current draft author. */
final readonly class ReadScopedDailyProgressReport
{
    /** @var list<string> */
    private const AUTHOR_ROLES = ['contractor-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteDailyReportRepository $reports,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $contractId, string $reportId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $report = $this->reports->report($reportId);
        if ($account === null || ! $this->siteIsAvailable($contract) || $report === null || $contract->projectId !== $projectId
            || $report->project_id !== $projectId || $report->contract_id !== $contractId) {
            return ['status' => 'inaccessible'];
        }
        $ownerCanRead = $report->state === 'issued' && $account->company_id === $contract->ownerCompanyId
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.daily-report.read', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::None, now(), phase: 'Execution', recordState: $report->state));
        $consultantCanRead = $report->state === 'issued' && $account->company_id !== $contract->ownerCompanyId
            && $this->contracts->activeExecutionAppointmentId($account->company_id, $projectId, $contractId, now()) !== null
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.daily-report.read', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::Execution, now(), phase: 'Execution', recordState: $report->state));
        $authorCanReadDraft = $report->state === 'draft'
            && $report->author_customer_account_id === $account->id
            && $report->author_company_id === $account->company_id
            && $account->company_id === $contract->awardedCompanyId
            && (int) $report->contract_business_version === $contract->businessVersion
            && $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.daily-report.submit',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                now(),
                self::AUTHOR_ROLES,
                phase: 'Execution',
                recordState: 'draft',
            ));
        $contractorCanRead = $account->company_id === $contract->awardedCompanyId
            && $report->author_company_id === $contract->awardedCompanyId
            && $report->state === 'issued'
            && (int) $report->contract_business_version === $contract->businessVersion
            && $this->access->allows(new ScopedAccessRequest($account->id, 'site.daily-report.read', ScopedGrantScope::contract($projectId, $contractId), AppointmentRequirement::None, now(), phase: 'Execution', recordState: 'issued'));
        if (! $ownerCanRead && ! $consultantCanRead && ! $contractorCanRead && ! $authorCanReadDraft) {
            return ['status' => 'inaccessible'];
        }
        $content = json_decode($report->content, true);
        if (! is_array($content)) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'data' => [
            'ref' => ['recordType' => 'daily-report', 'recordId' => $report->id, 'businessVersion' => (int) $report->business_version],
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId], 'reportDate' => $report->report_date, 'state' => $report->state,
            'author' => ['customerAccountId' => $report->author_customer_account_id, 'companyId' => $report->author_company_id], 'submittedAt' => $report->submitted_at,
            'correctsReportId' => $report->corrects_report_id, 'rootReportId' => $report->root_report_id, 'correctionReason' => $report->correction_reason, 'content' => $content,
        ]];
    }

    private function siteIsAvailable(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available';
    }
}
