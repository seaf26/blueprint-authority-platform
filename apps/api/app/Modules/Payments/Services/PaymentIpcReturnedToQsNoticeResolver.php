<?php

namespace App\Modules\Payments\Services;

use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

final readonly class PaymentIpcReturnedToQsNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.ipc.re-return';

    /** @var list<string> */
    private const ROLES = ['execution-quantity-surveyor'];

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
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        if ($account === null) {
            return null;
        }

        $source = DB::table('payment_ipc_claim_re_returns as returns')
            ->join('payment_ipc_claims as claims', 'claims.id', '=', 'returns.claim_id')
            ->join('payment_ipc_claim_qs_decisions as decisions', 'decisions.id', '=', 'returns.qs_decision_id')
            ->join('contracts', 'contracts.id', '=', 'returns.contract_id')
            ->where('returns.id', $sourceId)
            ->where('returns.business_version', $businessVersion)
            ->where('decisions.qs_customer_account_id', $recipientAccountId)
            ->where('claims.project_id', $projectId)
            ->where('contracts.project_id', $projectId)
            ->whereColumn('claims.contract_id', 'contracts.id')
            ->whereColumn('decisions.claim_id', 'claims.id')
            ->whereColumn('decisions.contract_id', 'contracts.id')
            ->first([
                'claims.id as claim_id', 'claims.contract_id', 'claims.business_version as claim_business_version',
                'claims.record_version as claim_record_version', 'claims.state as claim_state',
                'returns.qs_decision_id', 'returns.target_business_version', 'returns.target_concurrency_version',
                'returns.re_customer_account_id', 'returns.re_company_id', 'returns.re_role_id',
                'decisions.qs_customer_account_id', 'contracts.state as contract_state',
            ]);

        if ($source === null || $source->qs_customer_account_id !== $recipientAccountId
            || $source->claim_state !== 'submitted'
            || (int) $source->target_business_version !== (int) $source->claim_business_version
            || (int) $source->target_concurrency_version !== (int) $source->claim_record_version
            || $source->re_customer_account_id === $recipientAccountId
            || ! $this->access->allows(new ScopedAccessRequest(
                $recipientAccountId,
                'payments.ipc.qs-certify',
                ScopedGrantScope::contract($projectId, $source->contract_id),
                AppointmentRequirement::Execution,
                now(),
                self::ROLES,
                phase: 'Execution',
                recordState: 'submitted',
            ))) {
            return null;
        }

        return [
            'code' => 'payment-ipc-returned-to-qs',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($source->contract_id).'/payments#ipc-claim-'.rawurlencode($source->claim_id),
        ];
    }
}
