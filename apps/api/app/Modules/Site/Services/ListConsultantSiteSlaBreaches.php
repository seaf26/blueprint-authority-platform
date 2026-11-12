<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

final readonly class ListConsultantSiteSlaBreaches
{
    private const PAGE_SIZE = 50;

    private const ROLES = ['owner-administrator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,page:int,has_more:bool} */
    public function execute(User $user, string $contractId, int $page = 1): array
    {
        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        if ($contract === null || $actor === null || $actor->company_id !== $contract->ownerCompanyId
            || ! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'contract.read',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Contracts',
                recordState: $contract->state,
            ))) {
            return ['status' => 'inaccessible', 'items' => [], 'page' => $page, 'has_more' => false];
        }

        $grades = DB::table('site_inspection_grade_ab_decisions')
            ->select(['inspection_request_id', 'project_id', 'contract_id', 'contract_business_version', 'grade', 'inspected_at as graded_at'])
            ->unionAll(DB::table('site_inspection_grade_c_decisions')
                ->select(['inspection_request_id', 'project_id', 'contract_id', 'contract_business_version', DB::raw("'C' as grade"), 'inspected_at as graded_at']))
            ->unionAll(DB::table('site_inspection_grade_d_decisions')
                ->select(['inspection_request_id', 'project_id', 'contract_id', 'contract_business_version', DB::raw("'D' as grade"), 'inspected_at as graded_at']));

        $rows = DB::table('site_consultant_sla_breaches as breach')
            ->join('site_inspection_requests as inspection', function ($join): void {
                $join->on('inspection.id', '=', 'breach.inspection_request_id')
                    ->on('inspection.project_id', '=', 'breach.project_id')
                    ->on('inspection.contract_id', '=', 'breach.contract_id')
                    ->on('inspection.contract_business_version', '=', 'breach.contract_business_version');
            })
            ->leftJoinSub($grades, 'grade', function ($join): void {
                $join->on('grade.inspection_request_id', '=', 'breach.inspection_request_id')
                    ->on('grade.project_id', '=', 'breach.project_id')
                    ->on('grade.contract_id', '=', 'breach.contract_id')
                    ->on('grade.contract_business_version', '=', 'breach.contract_business_version');
            })
            ->where('breach.project_id', $contract->projectId)
            ->where('breach.contract_id', $contract->id)
            ->where('breach.contract_business_version', $contract->businessVersion)
            ->orderByDesc('breach.recorded_at')
            ->orderBy('breach.id')
            ->offset(($page - 1) * self::PAGE_SIZE)
            ->limit(self::PAGE_SIZE + 1)
            ->get([
                'breach.id as breach_id',
                'breach.business_version as breach_business_version',
                'breach.inspection_request_id',
                'breach.responsible_company_id',
                'breach.responsible_customer_account_id',
                'breach.submitted_at',
                'breach.original_due_at',
                'breach.adjusted_due_at',
                'breach.escalation_due_at',
                'breach.recorded_at',
                'inspection.inspection_number',
                'inspection.state as inspection_state',
                'inspection.business_version as inspection_business_version',
                'grade.grade',
                'grade.graded_at',
            ]);

        $hasMore = $rows->count() > self::PAGE_SIZE;
        $items = $rows->take(self::PAGE_SIZE)->map(static fn (object $row): array => [
            'breach_ref' => ['recordType' => 'consultant-sla-breach', 'recordId' => $row->breach_id, 'businessVersion' => (int) $row->breach_business_version],
            'inspection_ref' => ['recordType' => 'inspection-request', 'recordId' => $row->inspection_request_id, 'businessVersion' => (int) $row->inspection_business_version],
            'inspection_number' => $row->inspection_number === null ? null : (int) $row->inspection_number,
            'inspection_state' => (string) $row->inspection_state,
            'responsible_company_id' => (string) $row->responsible_company_id,
            'responsible_customer_account_id' => $row->responsible_customer_account_id === null ? null : (string) $row->responsible_customer_account_id,
            'submitted_at' => (string) $row->submitted_at,
            'original_due_at' => (string) $row->original_due_at,
            'adjusted_due_at' => (string) $row->adjusted_due_at,
            'escalation_due_at' => (string) $row->escalation_due_at,
            'recorded_at' => (string) $row->recorded_at,
            'grade_outcome' => $row->grade === null ? null : ['grade' => (string) $row->grade, 'graded_at' => (string) $row->graded_at],
        ])->values()->all();

        return ['status' => 'ready', 'items' => $items, 'page' => $page, 'has_more' => $hasMore];
    }
}
