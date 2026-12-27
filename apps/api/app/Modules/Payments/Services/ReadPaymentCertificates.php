<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Payment certificates of one contract (spec 363, sections 5 and 10). Everyone who can read the contract sees where each
 * certificate stands; amounts are added only for the people of CertificateMoneyAccess and are left out for the others.
 */
final readonly class ReadPaymentCertificates
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private CertificateCalculation $certificates,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function list(User $user, string $contractId): array
    {
        $reader = $this->reader($user, $contractId);
        if ($reader === null) {
            return ['status' => 'not-found'];
        }
        $rows = $this->rows($reader['contract']);

        return ['status' => 'ok', 'data' => [
            ...$this->heading($reader),
            'items' => $rows->map(fn (object $row): array => $this->summary($row, $reader))->values()->all(),
        ]];
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function show(User $user, string $contractId, string $claimId): array
    {
        $reader = $this->reader($user, $contractId);
        $row = $reader === null ? null : $this->rows($reader['contract'], $claimId)->first();
        if ($reader === null || $row === null) {
            return ['status' => 'not-found'];
        }

        return ['status' => 'ok', 'data' => [
            ...$this->heading($reader),
            'certificate' => [...$this->summary($row, $reader), 'calculation' => $reader['sees_amounts'] ? $this->calculation($row, $reader['contract']) : null],
        ]];
    }

    /** @return array{account_id:string,contract:SiteContractSnapshot,sees_amounts:bool,has_rules:bool,may_approve:bool,terms:object}|null */
    private function reader(User $user, string $contractId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || ! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return null;
        }

        return [
            'account_id' => (string) $account->id, 'contract' => $contract,
            'sees_amounts' => CertificateMoneyAccess::seesAmounts($this->access, $account->id, $account->company_id, $contract),
            'has_rules' => ContractPaymentRules::forContract($contractId, 0) !== null,
            'may_approve' => $account->company_id === $contract->ownerCompanyId && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'ipc.owner-approve', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(),
                ['owner-ceo', 'owner-finance'], phase: 'Payment', recordState: 're-certified',
            )),
            'terms' => DB::table('contracts')->where('id', $contractId)->first(['currency', 'payment_period_days']),
        ];
    }

    /**
     * @param  array{contract:SiteContractSnapshot,sees_amounts:bool,has_rules:bool,terms:object}  $reader
     * @return array<string,mixed>
     */
    private function heading(array $reader): array
    {
        return [
            'contract_id' => $reader['contract']->id, 'has_payment_rules' => $reader['has_rules'], 'sees_amounts' => $reader['sees_amounts'],
            ...($reader['sees_amounts'] ? [
                'currency' => $reader['terms']->currency,
                'unsettled_minor' => $reader['has_rules'] ? CertificateCalculation::unsettledMinor($reader['contract']->id) : 0,
            ] : []),
        ];
    }

    /** @return Collection<int,object> */
    private function rows(SiteContractSnapshot $contract, ?string $claimId = null): Collection
    {
        $openDispute = DB::table('payment_ipc_owner_disputes as dispute')
            ->leftJoin('payment_ipc_owner_dispute_responses as response', 'response.dispute_id', '=', 'dispute.id')
            ->whereNull('response.id')->selectRaw('dispute.claim_id, MAX(dispute.disputed_at) as disputed_at')->groupBy('dispute.claim_id');
        $paid = DB::table('payment_ipc_claim_installments')->selectRaw('claim_id, SUM(amount_minor) as paid_minor')->groupBy('claim_id');

        return DB::table('payment_ipc_claims as claim')
            ->leftJoin('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_returns as returned', 'returned.claim_id', '=', 'claim.id')
            ->leftJoinSub($openDispute, 'dispute', 'dispute.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_owner_instructions as instruction', 'instruction.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_approved_payables as payable', 'payable.instruction_id', '=', 'instruction.id')
            ->leftJoin('payment_certificate_calculations as certificate', 'certificate.instruction_id', '=', 'instruction.id')
            ->leftJoinSub($paid, 'paid', 'paid.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_variation_lines as variation', 'variation.claim_id', '=', 'claim.id')
            ->leftJoin('payment_variation_order_versions as variation_version', function ($join): void {
                $join->on('variation_version.variation_order_id', '=', 'variation.variation_order_id')
                    ->on('variation_version.business_version', '=', 'variation.variation_business_version');
            })
            ->where('claim.contract_id', $contract->id)->where('claim.project_id', $contract->projectId)
            ->where('claim.state', 'submitted')
            ->when($claimId !== null, static fn ($query) => $query->where('claim.id', $claimId))
            // A claim that was sent back and submitted again is followed by its newer version.
            ->whereNotExists(function ($query): void {
                $query->selectRaw('1')->from('payment_ipc_claims as revision')->whereColumn('revision.revision_of_claim_id', 'claim.id');
            })
            ->orderByDesc('claim.submitted_at')->orderByDesc('claim.id')
            ->get([
                'claim.id', 'claim.business_version', 'claim.record_version', 'claim.contract_business_version', 'claim.submitted_at',
                'claim.submitted_by_customer_account_id', 'qs.id as qs_id', 'qs.decided_at as checked_at', 'qs.qs_customer_account_id',
                're.id as re_id', 're.clock_started_at', 're.created_at as certified_at', 're.re_customer_account_id', 'returned.id as returned_id',
                'dispute.disputed_at', 'instruction.id as instruction_id', 'instruction.issued_at as approved_at',
                'payable.amount_minor as payable_minor', 'payable.currency as payable_currency', 'payable.evidence_file_version_id',
                'certificate.certificate_number', 'certificate.calculated_minor', 'certificate.approved_minor', 'certificate.reason',
                'certificate.calculation', 'certificate.calculation_digest', 'paid.paid_minor',
                'variation.claimed_basis_points', 'variation.certified_basis_points', 'variation.returned_at as variation_returned_at',
                'variation.returned_reason as variation_returned_reason', 'variation_version.work_item_code as variation_item_code',
                'variation_version.changed_scope as variation_scope',
            ]);
    }

    /**
     * @param  array{account_id:string,contract:SiteContractSnapshot,sees_amounts:bool,has_rules:bool,may_approve:bool,terms:object}  $reader
     * @return array<string,mixed>
     */
    private function summary(object $row, array $reader): array
    {
        $stage = self::stage($row);
        $period = $reader['terms']->payment_period_days === null ? null : (int) $reader['terms']->payment_period_days;
        $isActor = in_array($reader['account_id'], [(string) $row->submitted_by_customer_account_id, (string) $row->qs_customer_account_id, (string) $row->re_customer_account_id], true);
        $approved = $row->certificate_number !== null ? (int) $row->approved_minor : ($row->payable_minor === null ? null : (int) $row->payable_minor);

        return [
            'claim_id' => (string) $row->id, 'business_version' => (int) $row->business_version,
            'concurrency_version' => (int) ($row->record_version ?? $row->business_version),
            'stage' => $stage, 'certificate_number' => $row->certificate_number === null ? null : (int) $row->certificate_number,
            'variation' => $row->claimed_basis_points === null ? null : [
                'item_code' => (string) $row->variation_item_code, 'changed_scope' => (string) $row->variation_scope,
                'claimed_basis_points' => (int) $row->claimed_basis_points,
                'certified_basis_points' => $row->certified_basis_points === null ? null : (int) $row->certified_basis_points,
                'returned_reason' => $row->variation_returned_reason === null ? null : (string) $row->variation_returned_reason,
            ],
            'submitted_at' => self::time($row->submitted_at), 'checked_at' => self::time($row->checked_at),
            'certified_at' => self::time($row->certified_at), 'approved_at' => self::time($row->approved_at),
            'payment_due_date' => $stage === 'nothing-to-pay' || $row->re_id === null ? null : IpcMoneyPreview::dueDate((string) $row->clock_started_at, $period),
            'can_approve' => $stage === 'with-owner' && $reader['has_rules'] && $reader['may_approve'] && ! $isActor
                && (int) $row->contract_business_version === $reader['contract']->businessVersion,
            ...($reader['sees_amounts'] ? [
                'calculated_minor' => $row->calculated_minor === null ? null : (int) $row->calculated_minor,
                'approved_minor' => $approved,
                'difference_minor' => $row->certificate_number === null ? null : (int) $row->calculated_minor - (int) $row->approved_minor,
                'reason' => $row->reason === null ? null : (string) $row->reason,
                'paid_minor' => (int) ($row->paid_minor ?? 0),
            ] : []),
        ];
    }

    private static function stage(object $row): string
    {
        if ($row->instruction_id !== null) {
            if ($row->certificate_number !== null && (int) $row->approved_minor === 0) {
                return 'nothing-to-pay';
            }
            if ($row->payable_minor === null) {
                return 'amount-missing';
            }

            return match (true) {
                (int) $row->paid_minor >= (int) $row->payable_minor => 'paid',
                (int) $row->paid_minor > 0 => 'part-paid',
                default => 'approved',
            };
        }

        return match (true) {
            $row->returned_id !== null || $row->variation_returned_at !== null => 'returned',
            $row->re_id !== null => $row->disputed_at !== null ? 'disputed' : 'with-owner',
            $row->qs_id !== null => 'with-resident-engineer',
            default => 'with-quantity-surveyor',
        };
    }

    /**
     * The saved calculation of an approved certificate, or the one that would be approved now. Null while the claim is not
     * certified yet, and for contracts and certificates from before the payment rules.
     *
     * @return array<string,mixed>|null
     */
    private function calculation(object $row, SiteContractSnapshot $contract): ?array
    {
        if ($row->certificate_number !== null) {
            $saved = json_decode((string) $row->calculation, true, 32, JSON_THROW_ON_ERROR);

            return [
                ...$saved, 'before' => CertificateCalculation::figures($saved['before']),
                'this_certificate' => CertificateCalculation::figures($saved['this_certificate']), 'to_date' => CertificateCalculation::figures($saved['to_date']),
                'digest' => (string) $row->calculation_digest, 'blocked_reason' => null,
            ];
        }
        if ($row->re_id === null || $row->instruction_id !== null || $row->variation_returned_at !== null) {
            return null;
        }

        return $this->certificates->forClaim($contract->id, $row);
    }

    private static function time(mixed $value): ?string
    {
        return $value === null ? null : CarbonImmutable::parse((string) $value, 'UTC')->toIso8601ZuluString();
    }
}
