<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class PaymentIpcOwnerDisputeResponseNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.ipc.owner-dispute-response';

    /** @var list<string> */
    private const ROLES = ['owner-ceo', 'owner-finance'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        if ($businessVersion !== 1) {
            return null;
        }
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null) {
            return null;
        }

        $source = DB::table('payment_ipc_owner_dispute_responses as responses')
            ->join('payment_ipc_owner_disputes as disputes', 'disputes.id', '=', 'responses.dispute_id')
            ->join('payment_ipc_claims as claims', 'claims.id', '=', 'disputes.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs_decisions', 'qs_decisions.id', '=', 'responses.qs_decision_id')
            ->join('payment_ipc_claim_re_certifications as re_certifications', 're_certifications.id', '=', 'responses.re_certification_id')
            ->join('contracts', 'contracts.id', '=', 'disputes.contract_id')
            ->where('responses.id', $sourceId)
            ->where('disputes.owner_customer_account_id', $recipientAccountId)
            ->where('disputes.project_id', $projectId)
            ->where('contracts.project_id', $projectId)
            ->whereColumn('disputes.owner_company_id', 'contracts.owner_company_id')
            ->whereColumn('claims.project_id', 'disputes.project_id')
            ->whereColumn('claims.contract_id', 'contracts.id')
            ->whereColumn('qs_decisions.claim_id', 'claims.id')
            ->whereColumn('qs_decisions.contract_id', 'contracts.id')
            ->whereColumn('re_certifications.claim_id', 'claims.id')
            ->whereColumn('re_certifications.contract_id', 'contracts.id')
            ->whereColumn('responses.dispute_id', 'disputes.id')
            ->whereColumn('responses.qs_decision_id', 'disputes.qs_decision_id')
            ->whereColumn('responses.re_certification_id', 'disputes.re_certification_id')
            ->first([
                'claims.id as claim_id', 'claims.contract_id', 'claims.business_version as claim_business_version',
                'claims.record_version as claim_record_version', 'claims.state as claim_state',
                'disputes.id as dispute_id', 'disputes.owner_company_id', 'disputes.target_business_version as dispute_business_version',
                'disputes.target_concurrency_version as dispute_concurrency_version', 'disputes.owner_customer_account_id',
                'responses.target_business_version as response_business_version', 'responses.target_concurrency_version as response_concurrency_version',
                'responses.re_customer_account_id', 'responses.re_company_id', 'responses.re_role_id',
                'contracts.state as contract_state',
            ]);

        if ($source === null || $source->owner_customer_account_id !== $recipientAccountId
            || $account->company_id !== $source->owner_company_id
            || $source->claim_state !== 'submitted'
            || (int) $source->dispute_business_version !== (int) $source->claim_business_version
            || (int) $source->dispute_concurrency_version !== (int) $source->claim_record_version
            || (int) $source->response_business_version !== (int) $source->claim_business_version
            || (int) $source->response_concurrency_version !== (int) $source->claim_record_version
            || $source->re_customer_account_id === $recipientAccountId
            || $source->re_role_id !== 'execution-resident-engineer'
            || ! $this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'ipc.owner-approve',
                ScopedGrantScope::contract($projectId, $source->contract_id),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Payment',
                recordState: 're-certified',
            ))) {
            return null;
        }

        $contract = $this->contracts->contractForSite($source->contract_id);
        if ($contract === null || $contract->projectId !== $projectId || $contract->state !== 'Active'
            || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return null;
        }

        return [
            'code' => 'payment-ipc-owner-dispute-reviewed',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($source->contract_id).'/payments#ipc-owner-dispute-'.rawurlencode($source->dispute_id),
        ];
    }
}
