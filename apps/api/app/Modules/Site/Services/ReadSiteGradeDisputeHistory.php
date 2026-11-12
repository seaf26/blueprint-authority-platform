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

final readonly class ReadSiteGradeDisputeHistory
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts) {}

    /** @return array{status:string,history?:array<string,mixed>} */
    public function read(User $user, string $disputeId, string $projectId, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $dispute = DB::table('site_grade_disputes')->where('id', $disputeId)->first();
        $inspection = $dispute === null ? null : DB::table('site_inspection_requests')->where('id', $dispute->inspection_request_id)->first();
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $dispute === null || $inspection === null || $contract === null || $dispute->project_id !== $projectId
            || $dispute->contract_id !== $contractId || $contract->projectId !== $projectId || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || (int) $dispute->contract_business_version !== $contract->businessVersion || (int) $inspection->contract_business_version !== $contract->businessVersion) {
            return ['status' => 'inaccessible'];
        }
        $scope = ScopedGrantScope::contract($projectId, $contractId);
        $contractorCanRead = $actor->company_id === $contract->awardedCompanyId && (
            $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ir.dispute', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state))
            || $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ir.dispute.escalate', $scope, AppointmentRequirement::None, now(), ['contractor-site-manager'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state))
        );
        $ownerCanRead = $actor->company_id === $contract->ownerCompanyId && (
            $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ir.dispute.finalize', $scope, AppointmentRequirement::None, now(), ['owner-ceo'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state))
            || $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ir.dispute.release', $scope, AppointmentRequirement::None, now(), ['owner-ceo'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state))
        );
        $canRead = $contractorCanRead || $ownerCanRead
            || ($this->contracts->activeExecutionAppointmentId($actor->company_id, $projectId, $contractId, now()) !== null && $this->access->allows(new ScopedAccessRequest($actor->id, 'site.ir.dispute.review', $scope, AppointmentRequirement::Execution, now(), ['execution-resident-engineer'], phase: 'Execution', discipline: $inspection->discipline, recordState: $inspection->state)));
        if (! $canRead) {
            return ['status' => 'inaccessible'];
        }

        $items = DB::table('site_grade_dispute_actions')->where('grade_dispute_id', $disputeId)->orderBy('timeline_sequence')->get();
        $operativeDecisionRef = $this->ref('inspection-grade', $dispute->original_decision_id, (int) $dispute->original_decision_business_version);
        foreach ($items as $item) {
            if ($item->action_type === 'decision' && (bool) $item->is_final && $item->outcome === 'overturned') {
                $operativeDecisionRef = $this->ref('site-grade-dispute-action', $item->id, (int) $item->business_version);
            }
        }

        return ['status' => 'ready', 'history' => [
            'disputeRef' => ['recordType' => 'grade-dispute', 'recordId' => $disputeId, 'businessVersion' => (int) $dispute->business_version],
            'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $inspection->id, 'businessVersion' => (int) $inspection->business_version],
            'originalGrade' => $dispute->original_grade,
            'originalDecisionRef' => ['recordType' => 'inspection-grade', 'recordId' => $dispute->original_decision_id, 'businessVersion' => (int) $dispute->original_decision_business_version],
            'operativeDecisionRef' => $operativeDecisionRef,
            'items' => $items->map(static fn (object $item): array => [
                'ref' => ['recordType' => 'site-grade-dispute-action', 'recordId' => $item->id, 'businessVersion' => (int) $item->business_version],
                'action' => $item->action_type, 'decisionLevel' => $item->decision_level, 'outcome' => $item->outcome,
                'sequence' => (int) $item->timeline_sequence,
                'isFinal' => (bool) $item->is_final, 'priorActionRef' => $item->prior_action_id === null ? null : ['recordType' => 'site-grade-dispute-action', 'recordId' => $item->prior_action_id, 'businessVersion' => 1],
                'sourceRef' => ['recordType' => $item->source_record_type, 'recordId' => $item->source_record_id, 'businessVersion' => (int) $item->source_business_version],
                'dependentInspectionRef' => $item->dependent_inspection_request_id === null ? null : ['recordType' => 'inspection-request', 'recordId' => $item->dependent_inspection_request_id, 'businessVersion' => (int) $item->dependent_inspection_business_version],
                'reason' => $item->reason, 'evidenceRefs' => json_decode($item->evidence_refs, true, 512, JSON_THROW_ON_ERROR),
                'actorCustomerAccountId' => $item->actor_customer_account_id, 'actorCompanyId' => $item->actor_company_id, 'recordedAt' => $item->recorded_at,
            ])->all(),
        ]];
    }

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
