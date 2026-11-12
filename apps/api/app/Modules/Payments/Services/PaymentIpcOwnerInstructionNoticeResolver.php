<?php

namespace App\Modules\Payments\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class PaymentIpcOwnerInstructionNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.ipc.owner-instruction';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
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

        $source = DB::table('payment_ipc_claim_owner_instructions as instructions')
            ->join('payment_ipc_claims as claims', 'claims.id', '=', 'instructions.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs_decisions', 'qs_decisions.id', '=', 'instructions.qs_decision_id')
            ->join('payment_ipc_claim_re_certifications as re_certifications', 're_certifications.id', '=', 'instructions.re_certification_id')
            ->join('customer_accounts as owner_accounts', 'owner_accounts.id', '=', 'instructions.owner_customer_account_id')
            ->join('contracts', 'contracts.id', '=', 'instructions.contract_id')
            ->where('instructions.id', $sourceId)
            ->where('instructions.business_version', $businessVersion)
            ->where('claims.submitted_by_customer_account_id', $recipientAccountId)
            ->where('claims.project_id', $projectId)
            ->where('contracts.project_id', $projectId)
            ->whereColumn('claims.contract_id', 'contracts.id')
            ->whereColumn('qs_decisions.claim_id', 'claims.id')
            ->whereColumn('qs_decisions.contract_id', 'contracts.id')
            ->whereColumn('re_certifications.claim_id', 'claims.id')
            ->whereColumn('re_certifications.contract_id', 'contracts.id')
            ->whereColumn('instructions.qs_decision_id', 'qs_decisions.id')
            ->whereColumn('instructions.re_certification_id', 're_certifications.id')
            ->whereColumn('owner_accounts.company_id', 'contracts.owner_company_id')
            ->first([
                'claims.id as claim_id', 'claims.contract_id', 'claims.contractor_company_id',
                'claims.business_version as claim_business_version', 'claims.record_version as claim_record_version', 'claims.state as claim_state',
                'instructions.target_business_version', 'instructions.target_concurrency_version', 'instructions.owner_customer_account_id',
                'instructions.owner_role_id', 'contracts.state as contract_state', 'contracts.awarded_company_id',
            ]);

        if ($source === null || $account->company_id !== $source->contractor_company_id
            || $source->contractor_company_id !== $source->awarded_company_id
            || $source->claim_state !== 'submitted'
            || (int) $source->target_business_version !== (int) $source->claim_business_version
            || (int) $source->target_concurrency_version !== (int) $source->claim_record_version
            || $source->owner_customer_account_id === $recipientAccountId
            || ! in_array($source->owner_role_id, ['owner-ceo', 'owner-finance'], true)
            || ! $this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'contract.read',
                ScopedGrantScope::contract($projectId, $source->contract_id),
                AppointmentRequirement::None,
                now(),
                phase: 'Contracts',
                recordState: $source->contract_state,
            ))) {
            return null;
        }

        return [
            'code' => 'payment-ipc-owner-instruction-recorded',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($source->contract_id).'/payments#ipc-claim-'.rawurlencode($source->claim_id),
        ];
    }
}
