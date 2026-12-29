<?php

namespace App\Modules\Payments\Services;

use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Who is told what about the advance, settlements, returns of retention and payment rules (spec 374). It is asked again
 * every time a notice is listed or opened, so losing the right to the page also takes the notice away.
 */
final readonly class ContractPaymentStepNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'payments.contract-step';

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
        $step = $businessVersion !== 1 ? null : DB::table('payment_contract_audits')->where('id', $sourceId)->where('project_id', $projectId)->first();
        $account = $step === null ? null : $this->authority->activeCustomerAccountForId($recipientAccountId);
        $contract = $account === null ? null : $this->contracts->contractForSite((string) $step->contract_id);
        if ($contract === null || $contract->projectId !== $projectId || (string) $step->actor_customer_account_id === $recipientAccountId) {
            return null;
        }
        $aboutRules = str_starts_with((string) $step->action, 'payments.contract.rules.');
        $code = $aboutRules ? $this->rulesCode($step, $account, $contract) : $this->paymentCode($step, $account, $contract);

        return $code === null ? null : [
            'code' => $code,
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/contracts/'.rawurlencode($contract->id).'/payments/'
                .($aboutRules ? 'rules' : 'advance#payment-'.rawurlencode((string) $step->record_id)),
        ];
    }

    private function paymentCode(object $step, object $account, SiteContractSnapshot $contract): ?string
    {
        if (! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return null;
        }
        switch ($step->action) {
            case 'payments.contract.advance.approve':
            case 'payments.contract.settlement.approve':
            case 'payments.contract.retention.approve':
                return match (true) {
                    ContractPaymentAuthority::mayRecordTransfer($this->access, $account, $contract) => 'payment-transfer-to-record',
                    ContractPaymentAuthority::mayConfirmReceipt($this->access, $account, $contract) => 'payment-approved',
                    default => null,
                };
            case 'payments.contract.payment.transfer':
                return ContractPaymentAuthority::mayConfirmReceipt($this->access, $account, $contract) ? 'payment-receipt-to-confirm' : null;
            case 'payments.contract.payment.receipt':
                $transferId = json_decode((string) $step->metadata, true, 8, JSON_THROW_ON_ERROR)['transferId'] ?? null;
                $people = [
                    DB::table('payment_contract_transfers')->where('id', $transferId)->value('verifying_customer_account_id'),
                    DB::table('payment_contract_payables')->where('id', $step->record_id)->value('approved_by_customer_account_id'),
                ];

                return $account->company_id === $contract->ownerCompanyId && in_array($account->id, $people, true) ? 'payment-receipt-confirmed' : null;
            default:
                return null;
        }
    }

    /** The contractor's side is never told of rules the Owner CEO has not confirmed. */
    private function rulesCode(object $step, object $account, SiteContractSnapshot $contract): ?string
    {
        $role = PaymentRuleChanges::role($this->access, $account, $contract);
        $proposal = $role === null ? null : DB::table('contract_payment_rule_proposals')->where('id', $step->record_id)->where('contract_id', $contract->id)->first(['id', 'prepared_by_customer_account_id']);
        if ($proposal === null) {
            return null;
        }
        $isCeo = $role === PaymentRuleChanges::CEO;
        $isDirector = $role === PaymentRuleChanges::DIRECTOR;
        $prepared = $role === PaymentRuleChanges::MANAGER && (string) $proposal->prepared_by_customer_account_id === $account->id;
        if ($isDirector && ! PaymentRuleChanges::hasAnswer($proposal, PaymentRuleChanges::CEO, 'confirmed')) {
            return null;
        }
        $byContractor = (string) $step->company_id === $contract->awardedCompanyId;

        return match (Str::afterLast((string) $step->action, '.')) {
            'prepare' => $isCeo ? 'payment-rules-to-confirm' : null,
            'confirm' => match (true) {
                $byContractor => $isCeo || $prepared ? 'payment-rules-started' : null,
                $isDirector => 'payment-rules-to-confirm',
                default => $prepared ? 'payment-rules-owner-confirmed' : null,
            },
            'refuse' => $prepared || ($isCeo && $byContractor) ? 'payment-rules-refused' : null,
            'withdraw' => $isCeo || $isDirector ? 'payment-rules-withdrawn' : null,
            default => null,
        };
    }
}
