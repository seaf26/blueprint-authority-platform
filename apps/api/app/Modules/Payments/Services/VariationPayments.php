<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Claiming, checking and certifying the % done of an approved variation (spec 363, section 5). The claim then goes on like
 * any other: the Owner approves its certificate, Finance pays and the contractor confirms. Every step holds the contract
 * row, so two people cannot claim or certify the same variation at the same moment.
 */
final readonly class VariationPayments
{
    public const CHECK = ['permission' => 'payments.ipc.qs-certify', 'role' => 'execution-quantity-surveyor', 'state' => 'submitted'];

    public const CERTIFY = ['permission' => 'payments.ipc.re-certify', 'role' => 'execution-resident-engineer', 'state' => 'qs-certified'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private PaymentStepNotices $notices,
    ) {}

    /**
     * Every approved variation of the contract: what has been paid, and the claim that is under way.
     *
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return ['status' => 'not-found'];
        }
        $seesAmounts = CertificateMoneyAccess::seesAmounts($this->access, $account->id, $account->company_id, $contract);
        $currency = $this->currency($contractId);
        $hasRules = ContractPaymentRules::forContract($contractId, 0) !== null;
        $open = $hasRules && $this->available($contract);
        $mayClaim = $open && $this->mayClaim($account->id, $account->company_id, $contract);

        $items = [];
        $variations = ! $hasRules ? [] : DB::table('payment_variation_orders as variation')
            ->join('payment_variation_order_versions as version', function ($join): void {
                $join->on('version.variation_order_id', '=', 'variation.id')->on('version.business_version', '=', 'variation.current_business_version');
            })
            ->where('variation.contract_id', $contract->id)->where('variation.project_id', $contract->projectId)
            ->where('variation.state', VariationClaims::APPROVED)->orderBy('variation.created_at')->orderBy('variation.id')
            ->get(['variation.id', 'version.business_version', 'version.work_item_code', 'version.changed_scope', 'version.estimated_value', 'version.currency']);
        foreach ($variations as $variation) {
            $value = VariationClaims::valueMinor((string) $variation->estimated_value, (string) $variation->currency, $currency);
            $approved = VariationClaims::approvedBasisPoints((string) $variation->id);
            $line = DB::table('payment_ipc_claim_variation_lines as line')
                ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'line.claim_id')
                ->where('line.variation_order_id', $variation->id)->whereNull('instruction.id')
                // The claim under way, or else the last one that was sent back.
                ->orderByRaw('line.returned_at IS NOT NULL')->orderByDesc('line.created_at')->orderByDesc('line.id')->first(['line.*']);
            if ($line !== null && $line->returned_at !== null && $this->approvedSince($line)) {
                $line = null;
            }
            $underWay = $line !== null && $line->returned_at === null;
            $items[] = [
                'variation_order_id' => (string) $variation->id,
                'business_version' => (int) $variation->business_version,
                'item_code' => (string) $variation->work_item_code,
                'changed_scope' => (string) $variation->changed_scope,
                'payable' => $value !== null,
                'paid_basis_points' => $approved,
                'can_claim' => $mayClaim && $value !== null && ! $underWay && $approved < 10000,
                'claim' => $line === null ? null : $this->claimView($line, $account->id, $account->company_id, $contract, $open),
                ...($seesAmounts ? ['value_minor' => $value] : []),
            ];
        }

        return ['status' => 'ok', 'data' => [
            'contract_id' => $contract->id, 'has_payment_rules' => $hasRules, 'sees_amounts' => $seesAmounts,
            ...($seesAmounts ? ['currency' => $currency] : []),
            'items' => $items,
        ]];
    }

    /** @return array{status:string,claim_id?:string} */
    public function claim(User $user, string $contractId, string $commandId, string $variationId, int $basisPoints): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($account, $contractId, $commandId, $variationId, $basisPoints): array {
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            if (! $this->available($contract) || ! $this->mayClaim($account->id, $account->company_id, $contract)) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode([$account->id, $contractId, $variationId, $basisPoints], JSON_THROW_ON_ERROR));
            $prior = DB::table('payment_ipc_claim_commands')->where('command_id', $commandId)->lockForUpdate()->first();
            if ($prior !== null) {
                return $prior->actor_customer_account_id === $account->id && hash_equals($prior->command_fingerprint, $fingerprint)
                    ? ['status' => 'replayed', 'claim_id' => (string) $prior->claim_id]
                    : ['status' => 'retry-conflict'];
            }
            if (ContractPaymentRules::forContract($contractId, 0) === null) {
                return ['status' => 'no-rules'];
            }
            $variation = DB::table('payment_variation_orders')->where('id', $variationId)->where('contract_id', $contract->id)
                ->where('project_id', $contract->projectId)->lockForUpdate()->first();
            if ($variation === null) {
                return ['status' => 'not-found'];
            }
            if ($variation->state !== VariationClaims::APPROVED) {
                return ['status' => 'not-approved'];
            }
            $version = DB::table('payment_variation_order_versions')->where('variation_order_id', $variation->id)
                ->where('business_version', $variation->current_business_version)->first();
            $value = $version === null ? null : VariationClaims::valueMinor((string) $version->estimated_value, (string) $version->currency, $this->currency($contractId));
            if ($value === null) {
                return ['status' => 'value-unclear'];
            }
            if (VariationClaims::openLine((string) $variation->id, forUpdate: true) !== null) {
                return ['status' => 'claim-open'];
            }
            if ($basisPoints <= VariationClaims::approvedBasisPoints((string) $variation->id) || $basisPoints > 10000) {
                return ['status' => 'percent-invalid'];
            }

            $at = now();
            $claimId = (string) Str::uuid();
            DB::table('payment_ipc_claims')->insert([
                'id' => $claimId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
                'contract_business_version' => $contract->businessVersion, 'contractor_company_id' => $account->company_id,
                'submitted_by_customer_account_id' => $account->id, 'state' => 'submitted', 'business_version' => 1,
                'record_version' => 1, 'submitted_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            DB::table('payment_ipc_claim_variation_lines')->insert([
                'id' => (string) Str::uuid(), 'claim_id' => $claimId, 'contract_id' => $contract->id, 'variation_order_id' => $variation->id,
                'variation_business_version' => $variation->current_business_version, 'value_minor' => $value,
                'claimed_basis_points' => $basisPoints, 'created_at' => $at, 'updated_at' => $at,
            ]);
            DB::table('payment_ipc_claim_commands')->insert([
                'command_id' => $commandId, 'claim_id' => $claimId, 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => json_encode(['claimId' => $claimId], JSON_THROW_ON_ERROR), 'created_at' => $at,
            ]);
            $step = $this->audit('variation-claim', $account->id, $account->company_id, $contract, $claimId, ['variationOrderId' => $variation->id, 'basisPoints' => $basisPoints]);
            $this->tell($step, $contract, $account->id, [self::CHECK['permission']]);

            return ['status' => 'claimed', 'claim_id' => $claimId];
        }, 3);
    }

    /** The Quantity Surveyor's check of the % claimed. @return array{status:string} */
    public function check(User $user, string $contractId, string $claimId, int $basisPoints, ?string $reason): array
    {
        return $this->step($user, $contractId, $claimId, function (object $claim, object $line, object $account, SiteContractSnapshot $contract) use ($basisPoints, $reason): array {
            if (! self::decides($this->access, $account->id, $contract, self::CHECK) || $claim->submitted_by_customer_account_id === $account->id) {
                return ['status' => 'denied'];
            }
            if ($line->checked_basis_points !== null) {
                return ['status' => (int) $line->checked_basis_points === $basisPoints ? 'replayed' : 'already-done'];
            }
            $invalid = $this->invalidPercent($line, $basisPoints, (int) $line->claimed_basis_points, $reason);
            if ($invalid !== null) {
                return ['status' => $invalid];
            }
            $at = now();
            // The certificate's approval expects a check on every claim; a variation has no quantity to certify.
            DB::table('payment_ipc_claim_qs_decisions')->insert([
                'id' => (string) Str::uuid(), 'claim_id' => $claim->id, 'contract_id' => $contract->id, 'target_business_version' => 1,
                'target_concurrency_version' => 1, 'certified_quantity' => '0', 'qs_customer_account_id' => $account->id,
                'decided_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);
            DB::table('payment_ipc_claim_variation_lines')->where('id', $line->id)->update([
                'checked_basis_points' => $basisPoints, 'checked_reason' => $basisPoints === (int) $line->claimed_basis_points ? null : $reason, 'updated_at' => $at,
            ]);
            $step = $this->audit('variation-check', $account->id, $account->company_id, $contract, (string) $claim->id, ['basisPoints' => $basisPoints]);
            $this->tell($step, $contract, $account->id, [self::CERTIFY['permission']], [$claim->submitted_by_customer_account_id]);

            return ['status' => 'checked'];
        });
    }

    /** The Resident Engineer certifies the % and, with it, the claim: the payment period starts now. @return array{status:string} */
    public function certify(User $user, string $contractId, string $claimId, int $basisPoints, ?string $reason): array
    {
        return $this->step($user, $contractId, $claimId, function (object $claim, object $line, object $account, SiteContractSnapshot $contract) use ($basisPoints, $reason): array {
            $decision = DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim->id)->lockForUpdate()->first();
            if (! self::decides($this->access, $account->id, $contract, self::CERTIFY) || $claim->submitted_by_customer_account_id === $account->id
                || $decision?->qs_customer_account_id === $account->id) {
                return ['status' => 'denied'];
            }
            if ($line->certified_basis_points !== null) {
                return ['status' => (int) $line->certified_basis_points === $basisPoints ? 'replayed' : 'already-done'];
            }
            if ($decision === null || $line->checked_basis_points === null) {
                return ['status' => 'check-required'];
            }
            $invalid = $this->invalidPercent($line, $basisPoints, (int) $line->checked_basis_points, $reason, (int) $line->claimed_basis_points);
            if ($invalid !== null) {
                return ['status' => $invalid];
            }
            $at = now();
            DB::table('payment_ipc_claim_re_certifications')->insert([
                'id' => (string) Str::uuid(), 'claim_id' => $claim->id, 'qs_decision_id' => $decision->id, 'contract_id' => $contract->id,
                'target_business_version' => 1, 'target_concurrency_version' => 1, 're_customer_account_id' => $account->id,
                'clock_started_at' => $at, 'business_version' => 1, 'created_at' => $at, 'updated_at' => $at,
            ]);
            DB::table('payment_ipc_claim_variation_lines')->where('id', $line->id)->update([
                'certified_basis_points' => $basisPoints, 'certified_reason' => $basisPoints === (int) $line->checked_basis_points ? null : $reason, 'updated_at' => $at,
            ]);
            $step = $this->audit('variation-certify', $account->id, $account->company_id, $contract, (string) $claim->id, ['basisPoints' => $basisPoints]);
            $this->tell($step, $contract, $account->id, ['ipc.owner-approve'], [$claim->submitted_by_customer_account_id]);

            return ['status' => 'certified'];
        });
    }

    /**
     * Whoever holds the claim refuses it with a reason: the Quantity Surveyor, then the Resident Engineer, then an Owner
     * approver. Nothing is paid for it, and the contractor claims again.
     *
     * @return array{status:string}
     */
    public function sendBack(User $user, string $contractId, string $claimId, string $reason): array
    {
        return $this->step($user, $contractId, $claimId, function (object $claim, object $line, object $account, SiteContractSnapshot $contract) use ($reason): array {
            if (! $this->maySendBack($line, $claim, $account->id, $account->company_id, $contract)) {
                return ['status' => 'denied'];
            }
            $at = now();
            DB::table('payment_ipc_claim_variation_lines')->where('id', $line->id)->update([
                'returned_at' => $at, 'returned_by_customer_account_id' => $account->id, 'returned_reason' => $reason, 'updated_at' => $at,
            ]);
            $step = $this->audit('variation-send-back', $account->id, $account->company_id, $contract, (string) $claim->id, []);
            $this->tell($step, $contract, $account->id, [], [
                $claim->submitted_by_customer_account_id,
                DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claim->id)->value('qs_customer_account_id'),
                DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $claim->id)->value('re_customer_account_id'),
            ]);

            return ['status' => 'sent-back'];
        });
    }

    /**
     * @param  callable(object,object,object,SiteContractSnapshot):array{status:string}  $act
     * @return array{status:string}
     */
    private function step(User $user, string $contractId, string $claimId, callable $act): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($account, $contractId, $claimId, $act): array {
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            $claim = DB::table('payment_ipc_claims')->where('id', $claimId)->where('contract_id', $contractId)->lockForUpdate()->first();
            $line = $claim === null ? null : DB::table('payment_ipc_claim_variation_lines')->where('claim_id', $claimId)->lockForUpdate()->first();
            if (! $this->available($contract) || $line === null) {
                return ['status' => 'not-found'];
            }
            if ($line->returned_at !== null || DB::table('payment_ipc_claim_owner_instructions')->where('claim_id', $claimId)->lockForUpdate()->exists()) {
                return ['status' => 'already-done'];
            }

            return $act($claim, $line, $account, $contract);
        }, 3);
    }

    private function invalidPercent(object $line, int $basisPoints, int $before, ?string $reason, ?int $claimed = null): ?string
    {
        if ($basisPoints > ($claimed ?? $before) || $basisPoints < VariationClaims::approvedBasisPoints((string) $line->variation_order_id)) {
            return 'percent-invalid';
        }

        return $basisPoints !== $before && $reason === null ? 'reason-required' : null;
    }

    /** @return array<string,mixed> */
    private function claimView(object $line, string $accountId, string $companyId, SiteContractSnapshot $contract, bool $open): array
    {
        $claim = DB::table('payment_ipc_claims')->where('id', $line->claim_id)->first();
        $checkedBy = DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $line->claim_id)->value('qs_customer_account_id');
        $mine = $claim->submitted_by_customer_account_id === $accountId;
        $live = $open && $line->returned_at === null;
        $stage = match (true) {
            $line->returned_at !== null => 'returned',
            $line->certified_basis_points !== null => 'with-owner',
            $line->checked_basis_points !== null => 'with-resident-engineer',
            default => 'with-quantity-surveyor',
        };

        return [
            'claim_id' => (string) $line->claim_id, 'stage' => $stage,
            'claimed_basis_points' => (int) $line->claimed_basis_points,
            'checked_basis_points' => $line->checked_basis_points === null ? null : (int) $line->checked_basis_points,
            'checked_reason' => $line->checked_reason,
            'certified_basis_points' => $line->certified_basis_points === null ? null : (int) $line->certified_basis_points,
            'certified_reason' => $line->certified_reason,
            'returned_reason' => $line->returned_reason,
            'can_check' => $live && $stage === 'with-quantity-surveyor' && ! $mine && self::decides($this->access, $accountId, $contract, self::CHECK),
            'can_certify' => $live && $stage === 'with-resident-engineer' && ! $mine && $checkedBy !== $accountId && self::decides($this->access, $accountId, $contract, self::CERTIFY),
            'can_approve' => $live && $stage === 'with-owner' && $this->ownerApprover($accountId, $companyId, $contract)
                && ! $mine && $checkedBy !== $accountId
                && DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $line->claim_id)->value('re_customer_account_id') !== $accountId,
            'can_send_back' => $live && $this->maySendBack($line, $claim, $accountId, $companyId, $contract),
        ];
    }

    private function maySendBack(object $line, object $claim, string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        if ($claim->submitted_by_customer_account_id === $accountId) {
            return false;
        }
        if ($line->certified_basis_points !== null) {
            return $this->ownerApprover($accountId, $companyId, $contract);
        }

        return self::decides($this->access, $accountId, $contract, $line->checked_basis_points !== null ? self::CERTIFY : self::CHECK);
    }

    private function approvedSince(object $returned): bool
    {
        return DB::table('payment_ipc_claim_variation_lines as line')
            ->join('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'line.claim_id')
            ->where('line.variation_order_id', $returned->variation_order_id)->where('instruction.issued_at', '>=', $returned->returned_at)->exists();
    }

    private function mayClaim(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        return $companyId === $contract->awardedCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'payments.ipc.submit', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(),
            ['contractor-site-engineer'], phase: 'Execution', recordState: 'submitted',
        ));
    }

    /** @param array{permission:string,role:string,state:string} $step */
    public static function decides(ScopedAccessAuthorizer $access, string $accountId, SiteContractSnapshot $contract, array $step): bool
    {
        return $access->allows(new ScopedAccessRequest(
            $accountId, $step['permission'], ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(),
            [$step['role']], phase: 'Execution', recordState: $step['state'],
        ));
    }

    private function ownerApprover(string $accountId, string $companyId, SiteContractSnapshot $contract): bool
    {
        return $companyId === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
            $accountId, 'ipc.owner-approve', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(),
            ['owner-ceo', 'owner-finance'], phase: 'Payment', recordState: 're-certified',
        ));
    }

    private function available(?SiteContractSnapshot $contract): bool
    {
        return $contract !== null && $contract->state === 'Active' && $contract->siteActivation === 'Available'
            && $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) !== null;
    }

    private function currency(string $contractId): ?string
    {
        $currency = DB::table('contracts')->where('id', $contractId)->value('currency');

        return $currency === null ? null : (string) $currency;
    }

    /** @param list<string> $permissions @param list<string|null> $people */
    private function tell(string $stepId, SiteContractSnapshot $contract, string $actorId, array $permissions, array $people = []): void
    {
        $this->notices->send(VariationClaimStepNoticeResolver::SOURCE_TYPE, $stepId, $contract, $actorId, $permissions, $people);
    }

    /** @param array<string,mixed> $metadata @return string the id of this step */
    private function audit(string $action, string $accountId, string $companyId, SiteContractSnapshot $contract, string $claimId, array $metadata): string
    {
        $id = (string) Str::uuid();
        $at = now();
        DB::table('payment_ipc_audits')->insert([
            'id' => $id, 'action' => 'payments.ipc.'.$action, 'actor_customer_account_id' => $accountId,
            'company_id' => $companyId, 'project_id' => $contract->projectId, 'contract_id' => $contract->id,
            'record_id' => $claimId, 'metadata' => json_encode((object) $metadata, JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'created_at' => $at,
        ]);

        return $id;
    }
}
