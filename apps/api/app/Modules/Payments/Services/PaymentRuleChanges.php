<?php

namespace App\Modules\Payments\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\Contracts\DTOs\PaymentRulesStart;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Contracts\ScopedAccessAuthorizer;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Payments\Contracts\AdvancePaymentReader;
use Carbon\CarbonImmutable;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Payment rules for a contract that is already signed (spec 363, section 7): the Procurement Manager prepares them, the Owner
 * CEO and then the Contractor Director confirm exactly what they were shown. Only then does a new version start. Nothing
 * saved here is ever changed: a mistake is withdrawn or refused, and prepared again.
 */
final readonly class PaymentRuleChanges
{
    public const MANAGER = 'owner-procurement-manager';

    public const CEO = 'owner-ceo';

    public const DIRECTOR = 'contractor-director';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private CertificateCalculation $certificates,
        private AdvancePaymentReader $advance,
        private PaymentStepNotices $notices,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null) {
            return ['status' => 'not-found'];
        }
        $role = self::role($this->access, $account, $contract);
        $sees = $role !== null || CertificateMoneyAccess::seesAmounts($this->access, $account->id, $account->company_id, $contract);
        if (! $sees && ! CertificateMoneyAccess::seesStage($this->access, $account->id, $account->company_id, $contract)) {
            return ['status' => 'not-found'];
        }
        $row = DB::table('contracts')->where('id', $contractId)->first();
        $rules = ContractPaymentRules::forContract($contractId, (int) $row->retention_basis_points);
        $data = ['contract_id' => $contract->id, 'contract_active' => $contract->state === 'Active', 'has_payment_rules' => $rules !== null, 'sees_rules' => $sees];
        if (! $sees) {
            return ['status' => 'ok', 'data' => $data];
        }

        $proposal = $this->latest($contractId);
        $status = $proposal === null ? null : $this->status($proposal);
        // The owner's side agrees first; until then the other companies do not see what it is considering.
        if ($proposal !== null && $account->company_id !== $contract->ownerCompanyId && ! self::hasAnswer($proposal, self::CEO, 'confirmed')) {
            [$proposal, $status] = [null, null];
        }
        $active = $contract->state === 'Active';
        $open = in_array($status, ['waiting-owner', 'waiting-contractor', 'outdated'], true);
        $data += [
            'currency' => $row->currency === null ? null : (string) $row->currency,
            'contract_value_minor' => ContractDraftAdministration::contentDigest($row)['contract_value_minor'],
            'retention_basis_points' => (int) $row->retention_basis_points,
            'rules_version' => $rules->version ?? 0,
            'rules' => $rules?->toArray(),
            'agreed_after_signing' => $rules?->start !== null,
            'starting_figures' => $rules?->start?->figures(),
            // What these figures are now: what a later change of rules would start from.
            'so_far' => $rules === null ? null : $this->soFar($contractId, $rules),
            'proposal' => $proposal === null ? null : $this->shown($proposal, $status),
            'can_prepare' => $active && $role === self::MANAGER && ! $open,
            'can_withdraw' => $active && $role === self::MANAGER && $open,
            'can_answer' => $active && (($role === self::CEO && $status === 'waiting-owner') || ($role === self::DIRECTOR && $status === 'waiting-contractor')),
        ];
        if ($role === self::MANAGER) {
            $data['before_rules'] = $rules === null ? $this->certificates->approvedBeforeRules($contractId) : null;
            $data['advance_fixed'] = $rules !== null && $this->advanceIsFixed($contractId, $rules);
        }

        return ['status' => 'ok', 'data' => $data];
    }

    /**
     * @param  array{command_id:string,expected_rules_version:int,rules:array<string,mixed>,starting_figures:array{work_minor:int,advance_paid_minor:int,advance_recovered_minor:int,retention_held_minor:int}|null}  $input
     * @return array{status:string,id?:string}
     */
    public function prepare(User $user, string $contractId, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract, object $row, ?string $role) use ($input): array {
            if ($role !== self::MANAGER) {
                return ['status' => 'denied'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, 'prepare', $input);
            $replay = $this->replay('contract_payment_rule_proposals', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $current = ContractPaymentRules::forContract($contract->id, (int) $row->retention_basis_points);
            if (($current->version ?? 0) !== $input['expected_rules_version']) {
                return ['status' => 'content-changed'];
            }
            // Only the first rules of a contract take typed figures; after that the app knows them.
            if (($current === null) !== ($input['starting_figures'] !== null)) {
                return ['status' => 'invalid-figures'];
            }
            $latest = $this->latest($contract->id);
            if ($latest !== null && in_array($this->status($latest), ['waiting-owner', 'waiting-contractor', 'outdated'], true)) {
                return ['status' => 'already-open'];
            }
            if ($row->currency === null) {
                return ['status' => 'currency-missing'];
            }
            $rules = ContractPaymentRules::fromArray($input['rules'], (int) $row->retention_basis_points);
            $problem = $this->problem($contract->id, $current, $rules, $input['starting_figures']);
            if ($problem !== null) {
                return ['status' => $problem];
            }
            $counted = $this->certificates->approvedBeforeRules($contract->id)['certificates'];
            $id = (string) Str::uuid();
            $at = CarbonImmutable::now('UTC');
            $proposal = (object) [
                'contract_id' => $contract->id, 'replaces_rules_version' => $current->version ?? 0, 'rules' => json_encode($rules->toArray(), JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'starting_figures' => $input['starting_figures'] === null ? null : json_encode($input['starting_figures'], JSON_THROW_ON_ERROR), 'certificates_counted' => $counted,
            ];
            DB::table('contract_payment_rule_proposals')->insert([
                'id' => $id, 'number' => 1 + ($latest === null ? 0 : (int) $latest->number), ...(array) $proposal, 'content_digest' => $this->digest($proposal, $row),
                'prepared_by_customer_account_id' => $account->id, 'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint, 'prepared_at' => $at, 'created_at' => $at,
            ]);
            $step = $this->audit($account, $contract, 'prepare', $id, $at);
            $this->tell($step, $contract, $account, $account->id);

            return ['status' => 'saved', 'id' => $id];
        });
    }

    /** @param array{command_id:string,content_digest:string} $input @return array{status:string,id?:string} */
    public function confirm(User $user, string $contractId, string $proposalId, array $input): array
    {
        return $this->answer($user, $contractId, $proposalId, 'confirmed', $input);
    }

    /** @param array{command_id:string,content_digest:string,reason:string} $input @return array{status:string,id?:string} */
    public function refuse(User $user, string $contractId, string $proposalId, array $input): array
    {
        return $this->answer($user, $contractId, $proposalId, 'refused', $input);
    }

    /** @param array{command_id:string,content_digest:string} $input @return array{status:string,id?:string} */
    public function withdraw(User $user, string $contractId, string $proposalId, array $input): array
    {
        return $this->answer($user, $contractId, $proposalId, 'withdrawn', $input);
    }

    /** @param array{command_id:string,content_digest:string,reason?:string} $input @return array{status:string,id?:string} */
    private function answer(User $user, string $contractId, string $proposalId, string $answer, array $input): array
    {
        return $this->locked($user, $contractId, function (object $account, SiteContractSnapshot $contract, object $row, ?string $role) use ($proposalId, $answer, $input): array {
            if ($role === null || ($answer === 'withdrawn') !== ($role === self::MANAGER)) {
                return ['status' => 'denied'];
            }
            $proposal = DB::table('contract_payment_rule_proposals')->where('id', $proposalId)->where('contract_id', $contract->id)->first();
            if ($proposal === null || ($role === self::DIRECTOR && ! self::hasAnswer($proposal, self::CEO, 'confirmed'))) {
                return ['status' => 'not-found'];
            }
            $fingerprint = $this->fingerprint($account, $contract->id, $answer.':'.$proposalId, $input);
            $replay = $this->replay('contract_payment_rule_answers', $input['command_id'], $fingerprint);
            if ($replay !== null) {
                return $replay;
            }
            $status = $this->status($proposal);
            $turn = $role === self::CEO ? 'waiting-owner' : 'waiting-contractor';
            if ($status === 'outdated' && $answer === 'confirmed') {
                return ['status' => 'outdated'];
            }
            if ($answer === 'withdrawn' ? ! in_array($status, ['waiting-owner', 'waiting-contractor', 'outdated'], true) : $status !== $turn && $status !== 'outdated') {
                return ['status' => 'already-answered'];
            }
            // Both the text on the screen and the contract itself must still be what was prepared.
            if (! hash_equals((string) $proposal->content_digest, $input['content_digest']) || ! hash_equals($this->digest($proposal, $row), $input['content_digest'])) {
                return ['status' => 'content-changed'];
            }
            $current = ContractPaymentRules::forContract($contract->id, (int) $row->retention_basis_points);
            $rules = ContractPaymentRules::fromArray(json_decode((string) $proposal->rules, true, 8, JSON_THROW_ON_ERROR), (int) $row->retention_basis_points);
            $figures = $this->figures($proposal);
            if ($answer === 'confirmed') {
                // For example an advance approved since: its percentage can no longer change.
                $problem = $this->problem($contract->id, $current, $rules, $figures);
                if ($problem !== null) {
                    return ['status' => $problem];
                }
            }
            $id = (string) Str::uuid();
            $at = CarbonImmutable::now('UTC');
            DB::table('contract_payment_rule_answers')->insert([
                'id' => $id, 'proposal_id' => $proposalId, 'answer' => $answer, 'role_reference' => $role, 'customer_account_id' => $account->id, 'company_id' => $account->company_id,
                'content_digest' => $input['content_digest'], 'reason' => $input['reason'] ?? null, 'command_id' => $input['command_id'], 'command_fingerprint' => $fingerprint,
                'answered_at' => $at, 'created_at' => $at,
            ]);
            $step = $this->audit($account, $contract, ['confirmed' => 'confirm', 'refused' => 'refuse', 'withdrawn' => 'withdraw'][$answer], $proposalId, $at);
            if ($answer === 'confirmed' && $role === self::DIRECTOR) {
                $this->start($contract->id, $proposal, $current, $rules, $figures, $at);
            }
            $this->tell($step, $contract, $account, $proposal->prepared_by_customer_account_id);

            return ['status' => 'saved', 'id' => $id];
        });
    }

    /** The new version. @param array<string,int>|null $figures */
    private function start(string $contractId, object $proposal, ?ContractPaymentRules $current, ContractPaymentRules $rules, ?array $figures, CarbonImmutable $at): void
    {
        // What happened outside the certificates stays as both parties confirmed it the first time.
        $before = $current?->start;
        DB::table('contract_payment_rules')->insert([
            'id' => (string) Str::uuid(), 'contract_id' => $contractId, 'rules_version' => ($current->version ?? 0) + 1, ...$rules->columns(),
            'set_by_customer_account_id' => $proposal->prepared_by_customer_account_id, 'proposal_id' => $proposal->id,
            'start_work_minor' => $figures['work_minor'] ?? $before->workMinor ?? 0,
            'start_advance_paid_minor' => $figures['advance_paid_minor'] ?? $before->advancePaidMinor ?? 0,
            'start_advance_recovered_minor' => $figures['advance_recovered_minor'] ?? $before->advanceRecoveredMinor ?? 0,
            'start_retention_held_minor' => $figures['retention_held_minor'] ?? $before->retentionHeldMinor ?? 0,
            'after_certificate_number' => (int) DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->max('certificate_number'),
            'created_at' => $at, 'updated_at' => $at,
        ]);
    }

    /** Why these rules cannot start, or null. @param array<string,int>|null $figures */
    private function problem(string $contractId, ?ContractPaymentRules $current, ContractPaymentRules $rules, ?array $figures): ?string
    {
        if ($rules->takesMoreThanTheWork()) {
            return 'rules-exceed-work';
        }
        if ($figures !== null) {
            if ($figures['advance_recovered_minor'] > $figures['advance_paid_minor'] || $figures['work_minor'] < $figures['advance_recovered_minor'] + $figures['retention_held_minor']) {
                return 'invalid-figures';
            }
            // An advance already paid is a starting figure; a percentage would make the owner pay it again.
            if ($figures['advance_paid_minor'] > 0 && $rules->advanceBasisPoints > 0) {
                return 'advance-twice';
            }
            $left = $figures['advance_paid_minor'] - $figures['advance_recovered_minor'];
        } else {
            if ($current !== null && $rules->advanceBasisPoints !== $current->advanceBasisPoints && $this->advanceIsFixed($contractId, $current)) {
                return 'advance-fixed';
            }
            $soFar = $current === null ? null : $this->soFar($contractId, $current);
            $left = $soFar === null ? 0 : $soFar['advance_paid_minor'] - $soFar['advance_recovered_minor'];
        }

        // An advance is always recovered. A later change may keep a percentage that has nothing left to recover: certificates
        // approved while the parties answer must not make the prepared rules wrong.
        $recovers = $rules->recoveryBasisPoints > 0;
        $needed = $rules->advanceBasisPoints > 0 || $left > 0;

        return $needed === $recovers || (! $needed && $figures === null) ? null : 'invalid-recovery';
    }

    /** Once an advance was approved or paid, its percentage is history. */
    private function advanceIsFixed(string $contractId, ContractPaymentRules $current): bool
    {
        return ($current->start->advancePaidMinor ?? 0) > 0
            || DB::table('payment_contract_payables')->where('contract_id', $contractId)->where('kind', ContractPayments::ADVANCE)->exists();
    }

    /** @return array{work_minor:int,advance_paid_minor:int,advance_recovered_minor:int,retention_held_minor:int} */
    private function soFar(string $contractId, ContractPaymentRules $rules): array
    {
        $latest = DB::table('payment_certificate_calculations')->where('contract_id', $contractId)->orderByDesc('certificate_number')->value('calculation');
        $toDate = $latest === null ? null : json_decode((string) $latest, true, 32, JSON_THROW_ON_ERROR)['to_date'];
        $start = $rules->start ?? new PaymentRulesStart;

        return [
            'work_minor' => $start->workMinor + (int) ($toDate['work'] ?? 0), 'advance_paid_minor' => $this->advance->paidMinor($contractId),
            'advance_recovered_minor' => $start->advanceRecoveredMinor + (int) ($toDate['recovery'] ?? 0), 'retention_held_minor' => RetentionRelease::position($contractId)['held'],
        ];
    }

    private function latest(string $contractId): ?object
    {
        return DB::table('contract_payment_rule_proposals')->where('contract_id', $contractId)->orderByDesc('number')->first();
    }

    private function status(object $proposal): string
    {
        $answers = DB::table('contract_payment_rule_answers')->where('proposal_id', $proposal->id)->pluck('answer', 'role_reference');

        return match (true) {
            $answers->contains('withdrawn') => 'withdrawn',
            $answers->contains('refused') => 'refused',
            $answers->get(self::DIRECTOR) === 'confirmed' => 'in-force',
            // Another certificate was approved the old way since, so the typed starting figures are no longer right.
            (int) $proposal->replaces_rules_version === 0
                && $this->certificates->approvedBeforeRules((string) $proposal->contract_id)['certificates'] !== (int) $proposal->certificates_counted => 'outdated',
            $answers->get(self::CEO) === 'confirmed' => 'waiting-contractor',
            default => 'waiting-owner',
        };
    }

    public static function hasAnswer(object $proposal, string $role, string $answer): bool
    {
        return DB::table('contract_payment_rule_answers')->where('proposal_id', $proposal->id)->where('role_reference', $role)->where('answer', $answer)->exists();
    }

    /** @return array<string,mixed> */
    private function shown(object $proposal, string $status): array
    {
        return [
            'id' => (string) $proposal->id, 'status' => $status, 'content_digest' => (string) $proposal->content_digest,
            'rules' => ContractPaymentRules::fromArray(json_decode((string) $proposal->rules, true, 8, JSON_THROW_ON_ERROR), 0)->toArray(),
            'starting_figures' => $this->figures($proposal), 'replaces_rules_version' => (int) $proposal->replaces_rules_version,
            'prepared_at' => self::time($proposal->prepared_at),
            // The owner always answers first; two answers in the same second still come back in that order.
            'answers' => DB::table('contract_payment_rule_answers')->where('proposal_id', $proposal->id)->get()
                ->sortBy(static fn (object $answer): int => $answer->role_reference === self::CEO ? 0 : 1)->values()
                ->map(static fn (object $answer): array => [
                    'role' => (string) $answer->role_reference, 'answer' => (string) $answer->answer, 'reason' => $answer->reason === null ? null : (string) $answer->reason,
                    'answered_at' => self::time($answer->answered_at),
                ])->all(),
        ];
    }

    /** @return array{work_minor:int,advance_paid_minor:int,advance_recovered_minor:int,retention_held_minor:int}|null */
    private function figures(object $proposal): ?array
    {
        if ($proposal->starting_figures === null) {
            return null;
        }
        $saved = json_decode((string) $proposal->starting_figures, true, 4, JSON_THROW_ON_ERROR);

        return [
            'work_minor' => (int) $saved['work_minor'], 'advance_paid_minor' => (int) $saved['advance_paid_minor'],
            'advance_recovered_minor' => (int) $saved['advance_recovered_minor'], 'retention_held_minor' => (int) $saved['retention_held_minor'],
        ];
    }

    /** Everything both parties confirm, with the signed contract it belongs to. */
    private function digest(object $proposal, object $contract): string
    {
        return hash('sha256', json_encode([
            (string) $proposal->contract_id, ContractDraftAdministration::contentDigest($contract)['digest'], (int) $proposal->replaces_rules_version,
            ContractPaymentRules::fromArray(json_decode((string) $proposal->rules, true, 8, JSON_THROW_ON_ERROR), 0)->toArray(), $this->figures($proposal), (int) $proposal->certificates_counted,
        ], JSON_THROW_ON_ERROR));
    }

    /** The part this person has in agreeing rules: the same rights as preparing and signing the contract. */
    public static function role(ScopedAccessAuthorizer $access, object $account, SiteContractSnapshot $contract): ?string
    {
        $holds = static fn (string $permission, string $role): bool => $access->allows(new ScopedAccessRequest(
            (string) $account->id, $permission, ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::None, now(), [$role],
            phase: 'Contracts', recordState: $contract->state,
        ));

        return match (true) {
            $account->company_id === $contract->ownerCompanyId => match (true) {
                $holds('contract.sign', self::CEO) => self::CEO,
                $holds('contract.draft.manage', self::MANAGER) => self::MANAGER,
                default => null,
            },
            $account->company_id === $contract->awardedCompanyId => $holds('contract.sign', self::DIRECTOR) ? self::DIRECTOR : null,
            default => null,
        };
    }

    /**
     * The contract row is locked before anything is read, so two people can never answer or start rules at the same moment.
     *
     * @param  Closure(object,SiteContractSnapshot,object,?string):array{status:string,id?:string}  $command
     * @return array{status:string,id?:string}
     */
    private function locked(User $user, string $contractId, Closure $command): array
    {
        return DB::transaction(function () use ($user, $contractId, $command): array {
            $contract = $this->contracts->contractForSiteForUpdate($contractId);
            $account = $this->authority->customerAccountFor($user);
            if ($account === null || $contract === null || ! in_array($account->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true)) {
                return ['status' => 'not-found'];
            }
            if ($contract->state !== 'Active') {
                return ['status' => 'not-signed'];
            }

            return $command($account, $contract, DB::table('contracts')->where('id', $contractId)->first(), self::role($this->access, $account, $contract));
        }, 3);
    }

    /** @return array{status:string,id?:string}|null */
    private function replay(string $table, string $commandId, string $fingerprint): ?array
    {
        $prior = DB::table($table)->where('command_id', $commandId)->lockForUpdate()->first(['id', 'command_fingerprint']);
        if ($prior === null) {
            return null;
        }

        return hash_equals((string) $prior->command_fingerprint, $fingerprint) ? ['status' => 'replayed', 'id' => (string) $prior->id] : ['status' => 'retry-conflict'];
    }

    /** @param array<string,mixed> $input */
    private function fingerprint(object $account, string $contractId, string $target, array $input): string
    {
        ksort($input);

        return hash('sha256', json_encode([(string) $account->id, $contractId, $target, $input], JSON_THROW_ON_ERROR));
    }

    private function tell(string $stepId, SiteContractSnapshot $contract, object $account, string $preparedBy): void
    {
        $this->notices->send(ContractPaymentStepNoticeResolver::SOURCE_TYPE, $stepId, $contract, (string) $account->id, ['contract.sign'], [$preparedBy]);
    }

    /** @return string the id of this step */
    private function audit(object $account, SiteContractSnapshot $contract, string $step, string $proposalId, CarbonImmutable $at): string
    {
        $id = (string) Str::uuid();
        DB::table('payment_contract_audits')->insert([
            'id' => $id, 'action' => 'payments.contract.rules.'.$step, 'actor_customer_account_id' => $account->id, 'company_id' => $account->company_id,
            'project_id' => $contract->projectId, 'contract_id' => $contract->id, 'record_id' => $proposalId, 'metadata' => '{}', 'occurred_at' => $at, 'created_at' => $at,
        ]);

        return $id;
    }

    private static function time(mixed $value): string
    {
        return CarbonImmutable::parse((string) $value, 'UTC')->toIso8601ZuluString();
    }
}
