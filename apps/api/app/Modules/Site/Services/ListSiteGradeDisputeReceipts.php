<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;
use Illuminate\Support\Carbon;

/** Lists only the current awarded Contractor company's immutable dispute receipts. */
final readonly class ListSiteGradeDisputeReceipts
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteInspectionRepository $inspections,
    ) {}

    /** @return array{status:string,history?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $contractId, string $inspectionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $inspection = $this->inspections->inspection($inspectionId);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $inspection === null || $contract === null || $contract->projectId !== $projectId
            || $inspection->project_id !== $projectId || $inspection->contract_id !== $contractId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || (int) $inspection->contract_business_version !== $contract->businessVersion
            || $account->company_id !== $contract->awardedCompanyId
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.ir.dispute',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                discipline: $inspection->discipline,
                recordState: $inspection->state,
            ))) {
            return ['status' => 'inaccessible'];
        }

        $gradeC = $this->inspections->gradeCDecisionForInspection($inspectionId);
        $gradeD = $this->inspections->gradeDDecisionForInspection($inspectionId);
        if (($gradeC === null) === ($gradeD === null)) {
            return ['status' => 'inaccessible'];
        }
        $decision = $gradeC ?? $gradeD;
        $grade = $gradeC === null ? 'D' : 'C';
        $expectedState = $grade === 'C' ? 'correction-required' : 'rejected';
        if ($inspection->state !== $expectedState || $decision->inspection_request_id !== $inspectionId
            || $decision->project_id !== $projectId || $decision->contract_id !== $contractId
            || (int) $decision->contract_business_version !== $contract->businessVersion
            || (int) $decision->business_version !== 1) {
            return ['status' => 'inaccessible'];
        }

        $items = [];
        foreach ($this->inspections->gradeDisputesForInspection($projectId, $contractId, $inspectionId, $account->company_id) as $record) {
            if (! in_array($record->status, ['submitted'], true)
                || ! in_array($record->original_grade, ['C', 'D'], true)
                || $record->original_grade !== $grade
                || $record->original_decision_id !== $decision->id
                || (int) $record->original_decision_business_version !== (int) $decision->business_version
                || (int) $record->contract_business_version !== $contract->businessVersion
                || (int) $record->business_version !== 1) {
                return ['status' => 'inaccessible'];
            }
            $items[] = [
                'ref' => $this->ref('grade-dispute', $record->id, (int) $record->business_version),
                'status' => 'submitted',
                'submittedAt' => Carbon::parse($record->submitted_at)->toISOString(),
                'originalGrade' => $record->original_grade,
                'originalDecisionRef' => $this->ref('inspection-grade', $record->original_decision_id, (int) $record->original_decision_business_version),
            ];
        }

        return ['status' => 'ready', 'history' => [
            'inspectionRef' => $this->ref('inspection-request', $inspectionId, (int) $inspection->business_version),
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId],
            'items' => $items,
        ]];
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
