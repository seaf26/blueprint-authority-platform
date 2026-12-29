<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;

/** Who is told what about the payment claim of a variation (spec 374). Asked again every time a notice is listed or opened. */
final readonly class VariationClaimStepNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.variation-claim-step';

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
        $step = $businessVersion !== 1 ? null : DB::table('payment_ipc_audits as audit')
            ->join('payment_ipc_claims as claim', function ($join): void {
                $join->on('claim.id', '=', 'audit.record_id')->on('claim.contract_id', '=', 'audit.contract_id')->on('claim.project_id', '=', 'audit.project_id');
            })
            ->join('payment_ipc_claim_variation_lines as line', 'line.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_qs_decisions as decision', 'decision.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_certifications as certification', 'certification.claim_id', '=', 'claim.id')
            ->where('audit.id', $sourceId)->where('audit.project_id', $projectId)
            ->first([
                'audit.action', 'audit.actor_customer_account_id as actor', 'audit.contract_id', 'claim.id as claim_id', 'line.variation_order_id',
                'claim.submitted_by_customer_account_id as claimer', 'decision.qs_customer_account_id as checker', 'certification.re_customer_account_id as certifier',
            ]);
        $account = $step === null ? null : $this->authority->activeCustomerAccountForId($recipientAccountId);
        $contract = $account === null ? null : $this->contracts->contractForSite((string) $step->contract_id);
        if ($contract === null || $contract->projectId !== $projectId || $step->actor === $recipientAccountId
            || ! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return null;
        }
        $code = $this->code($step, $account, $contract);

        return $code === null ? null : [
            'code' => $code,
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($contract->id).'/payments'.match ($code) {
                'payment-variation-claim-to-approve' => '/certificates/'.rawurlencode($step->claim_id),
                'payment-transfer-to-record' => '#ipc-payment-'.rawurlencode($step->claim_id),
                default => '#variation-payment-'.rawurlencode($step->variation_order_id),
            },
        ];
    }

    private function code(object $step, object $account, SiteContractSnapshot $contract): ?string
    {
        $claimed = $step->claimer === $account->id && $account->company_id === $contract->awardedCompanyId;

        return match ($step->action) {
            'payments.ipc.variation-claim' => ! $claimed && VariationPayments::decides($this->access, $account->id, $contract, VariationPayments::CHECK) ? 'payment-variation-claim-to-check' : null,
            'payments.ipc.variation-check' => match (true) {
                $claimed => 'payment-variation-claim-checked',
                VariationPayments::decides($this->access, $account->id, $contract, VariationPayments::CERTIFY) => 'payment-variation-claim-to-certify',
                default => null,
            },
            'payments.ipc.variation-certify' => match (true) {
                $claimed => 'payment-variation-claim-certified',
                $step->checker !== $account->id && ContractPaymentAuthority::mayApprove($this->access, $account, $contract) => 'payment-variation-claim-to-approve',
                default => null,
            },
            'payments.ipc.variation-send-back' => $claimed || in_array($account->id, [$step->checker, $step->certifier], true) ? 'payment-variation-claim-sent-back' : null,
            'payments.ipc.owner-approve' => match (true) {
                $claimed => 'payment-variation-claim-approved',
                ContractPaymentAuthority::mayRecordTransfer($this->access, $account, $contract) => 'payment-transfer-to-record',
                default => null,
            },
            default => null,
        };
    }
}
