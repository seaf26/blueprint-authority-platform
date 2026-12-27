<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\ContractPaymentRules;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CompanyWideRoleSync;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\BoqSheet\TenderBoqComparison;
use App\Support\Money;
use Carbon\CarbonImmutable;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner Procurement drafts the contract from the accepted Letter of Award, enters the bill of quantities with unit rates
 * and the commercial terms (owner decision 2026-12-01). The contract stays a Draft, editable, until both parties sign.
 */
final readonly class ContractDraftAdministration
{
    public const DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    private const MANAGER_ROLES = ['owner-procurement-manager'];

    private const READER_ROLES = ['owner-procurement-manager', 'owner-ceo', 'owner-project-manager', 'contractor-director'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private UploadScopedEvidenceFileVersion $uploads,
        private TenderBoqComparison $boqComparison,
        private CompanyWideRoleSync $companyWideRoles,
    ) {}

    /** @return array{status:string,data?:array<string,mixed>} */
    public function createFromLetterOfAward(User $user, string $tenderId, UploadedFile $terms, int $retentionBasisPoints, int $paymentPeriodDays, string $completionDate): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $package = DB::table('tender_packages')->where('id', $tenderId)->first(['id', 'project_id', 'owner_company_id', 'state', 'business_version']);
        if ($actor === null || $package === null || $package->owner_company_id !== $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $loa = DB::table('tender_letters_of_award')->where('tender_package_id', $tenderId)->where('state', 'accepted')->first();
        if ($loa === null) {
            return ['status' => 'loa-not-accepted'];
        }
        $existing = $this->contractForLetter((string) $loa->id);
        if ($existing !== null) {
            return $this->authorizedForTender($actor, $package) === null ? ['status' => 'denied'] : ['status' => 'exists', 'data' => ['contract_id' => $existing->id]];
        }
        $role = $this->authorizedForTender($actor, $package);
        if ($role === null) {
            return ['status' => 'denied'];
        }

        $contractId = (string) Str::uuid();
        $stillAuthorized = fn (bool $replay): bool => $this->authorizedForTender($actor, $package) !== null;
        $created = false;
        $outcome = $this->uploads->handle(new ScopedFileUpload(
            file: $terms, commandId: 'contract-terms:'.$loa->id, uploaderActorId: $actor->id, uploaderCompanyId: $actor->company_id,
            projectId: (string) $package->project_id, owningRecordType: 'contract-terms', owningRecordId: $contractId, businessVersion: 1,
            stillAuthorized: $stillAuthorized, scopeTenderId: $tenderId, scopeContractId: $contractId,
            onCreated: function (FileVersionMetadata $metadata) use ($contractId, $package, $loa, $retentionBasisPoints, $paymentPeriodDays, $completionDate, &$created): void {
                $now = CarbonImmutable::now('UTC');
                DB::table('contracts')->insert([
                    'id' => $contractId, 'project_id' => $package->project_id, 'owner_company_id' => $package->owner_company_id, 'awarded_company_id' => $loa->company_id,
                    'tender_package_id' => $package->id, 'tender_business_version' => $package->business_version,
                    'accepted_loa_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => $loa->id, 'businessVersion' => (int) $loa->business_version], JSON_THROW_ON_ERROR),
                    'terms_file_version_id' => $metadata->id, 'state' => 'Draft', 'programme_status' => 'PendingApproval', 'site_activation' => 'Locked',
                    'required_handover_ref' => null, 'business_version' => 1, 'record_version' => 1,
                    'currency' => $loa->currency, 'retention_basis_points' => $retentionBasisPoints, 'payment_period_days' => $paymentPeriodDays, 'completion_date' => $completionDate,
                    'completion_date_source_ref' => json_encode(['recordType' => 'tender.loa', 'recordId' => $loa->id, 'businessVersion' => (int) $loa->business_version], JSON_THROW_ON_ERROR),
                    'created_at' => $now, 'updated_at' => $now,
                ]);
                $lines = $this->fillFromAwardedBid($contractId, $package, $loa, $metadata->id, $now);
                $this->event('contracts.draft.created', $contractId, (string) $package->owner_company_id, (string) $package->project_id, ['tender_id' => $package->id, 'letter_of_award_id' => $loa->id, 'boq_lines_from_bid' => $lines], $now);
                $created = true;
            },
        ));

        if ($created) {
            // Whole-company roles of both parties cover the new contract at once (owner decision 19 Dec 2026).
            $this->companyWideRoles->syncCompany((string) $package->owner_company_id);
            $this->companyWideRoles->syncCompany((string) $loa->company_id);

            return ['status' => 'created', 'data' => ['contract_id' => $contractId]];
        }
        $again = $this->contractForLetter((string) $loa->id);

        return $outcome->status === 'denied' || $again === null ? ['status' => 'denied'] : ['status' => 'exists', 'data' => ['contract_id' => $again->id]];
    }

    /**
     * Owner request 19 Dec 2026: when the tender was priced in the BOQ sheet, the draft's bill of quantities starts as
     * the awarded bid's sealed lines and rates, so nobody retypes them. Quantity lines keep their quantity and rate,
     * provisional sums become one lump-sum line, rate-only lines are left out (they carry no contract quantity). A line
     * the bidder left unpriced keeps no rate, which blocks signing until it is fixed. Returns how many lines were added.
     */
    private function fillFromAwardedBid(string $contractId, object $package, object $loa, string $termsFileVersionId, CarbonImmutable $now): int
    {
        $bid = $this->boqComparison->awardedBidLines((string) $package->id, (string) $loa->sealed_bid_id);
        if ($bid === null) {
            return 0;
        }
        $used = [];
        $count = 0;
        foreach ($bid['sections'] as $section) {
            $discipline = self::disciplineFor((string) ($section['title'] ?? ''));
            foreach ($section['lines'] ?? [] as $line) {
                $kind = (string) ($line['kind'] ?? 'item');
                if ($kind === 'provisional') {
                    $amount = $line['amount'] ?? null;
                    if ($amount === null || ! is_numeric((string) $amount) || bccomp((string) $amount, '0', 2) <= 0) {
                        continue;
                    }
                    $quantity = '1';
                    $rateMinor = (int) bcadd(bcmul((string) $amount, '100', 6), '0.5', 0);
                    $unit = 'LS';
                } elseif ($kind === 'item') {
                    $quantity = (string) ($line['quantity'] ?? '');
                    if (! is_numeric($quantity) || bccomp($quantity, '0', 9) <= 0) {
                        continue;
                    }
                    $rate = $bid['rates'][(string) $line['id']] ?? null;
                    $rateMinor = $rate === null || ! is_numeric($rate) ? null : (int) bcadd(bcmul($rate, '100', 6), '0.5', 0);
                    $unit = $line['unit'] ?? null;
                } else {
                    continue;
                }
                $count++;
                $code = trim((string) ($line['ref'] ?? ''));
                if ($code === '' || strlen($code) > 128 || preg_match('/^[A-Za-z0-9._\-\/ ]+$/', $code) !== 1 || isset($used[$code])) {
                    $code = 'L'.str_pad((string) $count, 3, '0', STR_PAD_LEFT);
                }
                $used[$code] = true;
                DB::table('contract_work_items')->insert([
                    'id' => (string) Str::uuid(), 'project_id' => $package->project_id, 'contract_id' => $contractId, 'contract_business_version' => 1,
                    'source_file_version_id' => $termsFileVersionId, 'source_locator' => 'Tender BOQ line '.($line['ref'] ?? $count), 'item_code' => $code,
                    'description' => mb_substr(trim((string) ($line['description'] ?? '')) ?: $code, 0, 500), 'discipline' => $discipline,
                    'unit' => $unit === null ? null : mb_substr((string) $unit, 0, 32), 'contracted_quantity' => $quantity,
                    'unit_rate_minor' => $rateMinor, 'location' => null, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            }
        }

        return $count;
    }

    /** The section's CSI division decides the discipline (owner mapping 7 Dec: MEP, low current, civil, else building). */
    private static function disciplineFor(string $title): string
    {
        if (preg_match('/\b(\d{2})\s?\d{2}\s?\d{2}\b/', $title, $match) !== 1) {
            return 'structural';
        }

        return match (true) {
            in_array($match[1], ['21', '22', '23', '25', '26'], true) => 'mep',
            in_array($match[1], ['27', '28'], true) => 'low-current',
            in_array($match[1], ['31', '32', '33'], true) => 'civil',
            in_array($match[1], ['02', '03', '04', '05'], true) => 'structural',
            default => 'architectural',
        };
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function read(User $user, string $contractId): array
    {
        $context = $this->context($user, $contractId, false);
        if (is_string($context)) {
            return ['status' => $context];
        }

        return ['status' => 'ok', 'data' => $this->workspace($context)];
    }

    /**
     * @param  list<array<string,mixed>>  $items
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function setBoq(User $user, string $contractId, array $items): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $items): array {
            $context = $this->context($user, $contractId, true, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            $contract = $context['contract'];
            if ($contract->state !== 'Draft') {
                return ['status' => 'not-draft'];
            }
            if (DB::table('contract_site_inspection_sla_terms')->where('contract_id', $contractId)->where('contract_business_version', $contract->business_version)->exists()) {
                return ['status' => 'sla-configured'];
            }
            $codes = array_column($items, 'item_code');
            if ($items === [] || count($codes) !== count(array_unique($codes))) {
                return ['status' => 'invalid-items'];
            }
            DB::table('contract_work_items')->where('contract_id', $contractId)->where('contract_business_version', $contract->business_version)->delete();
            $now = CarbonImmutable::now('UTC');
            foreach ($items as $index => $item) {
                DB::table('contract_work_items')->insert([
                    'id' => (string) Str::uuid(), 'project_id' => $contract->project_id, 'contract_id' => $contractId, 'contract_business_version' => $contract->business_version,
                    'source_file_version_id' => $contract->terms_file_version_id, 'source_locator' => 'BOQ line '.($index + 1), 'item_code' => $item['item_code'],
                    'description' => $item['description'], 'discipline' => $item['discipline'], 'unit' => $item['unit'], 'contracted_quantity' => $item['quantity'],
                    'unit_rate_minor' => $item['unit_rate_minor'], 'location' => $item['location'] ?? null, 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                ]);
            }
            $this->touch($contractId, $now);
            $this->event('contracts.draft.boq-set', $contractId, (string) $contract->owner_company_id, (string) $contract->project_id, ['line_count' => count($items), 'actor_customer_account_id' => $context['actor']->id], $now);

            return ['status' => 'ok', 'data' => $this->workspace($this->fresh($context))];
        });

        return $result;
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function setCommercialTerms(User $user, string $contractId, int $retentionBasisPoints, int $paymentPeriodDays, string $completionDate): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $retentionBasisPoints, $paymentPeriodDays, $completionDate): array {
            $context = $this->context($user, $contractId, true, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            if ($context['contract']->state !== 'Draft') {
                return ['status' => 'not-draft'];
            }
            if (ContractPaymentRules::forContract($contractId, $retentionBasisPoints)?->takesMoreThanTheWork()) {
                return ['status' => 'rules-exceed-work'];
            }
            $now = CarbonImmutable::now('UTC');
            DB::table('contracts')->where('id', $contractId)->update([
                'retention_basis_points' => $retentionBasisPoints, 'payment_period_days' => $paymentPeriodDays, 'completion_date' => $completionDate,
                'completion_date_source_ref' => $context['contract']->accepted_loa_ref, 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now,
            ]);
            $this->event('contracts.draft.terms-set', $contractId, (string) $context['contract']->owner_company_id, (string) $context['contract']->project_id, ['actor_customer_account_id' => $context['actor']->id], $now);

            return ['status' => 'ok', 'data' => $this->workspace($this->fresh($context))];
        });

        return $result;
    }

    /**
     * Spec 363: advance, recovery, retention limit and release, VAT and deductions. Replaces the draft's rules.
     *
     * @param  array{advance_basis_points:int,recovery_basis_points:int,retention_limit_basis_points:?int,completion_release_basis_points:int,vat:array{basis_points:int,after_recovery:bool,after_retention:bool}|null,deductions:list<array{name_en:string,name_ar:string,basis_points:int,base:string}>}  $input
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function setPaymentRules(User $user, string $contractId, array $input): array
    {
        /** @var array{status:string,data?:array<string,mixed>} $result */
        $result = DB::transaction(function () use ($user, $contractId, $input): array {
            $context = $this->context($user, $contractId, true, true);
            if (is_string($context)) {
                return ['status' => $context];
            }
            $contract = $context['contract'];
            if ($contract->state !== 'Draft') {
                return ['status' => 'not-draft'];
            }
            $rules = new ContractPaymentRules(
                $input['advance_basis_points'], $input['recovery_basis_points'], (int) $contract->retention_basis_points, $input['retention_limit_basis_points'],
                $input['completion_release_basis_points'], $input['vat'], $input['deductions'],
            );
            if ($rules->takesMoreThanTheWork()) {
                return ['status' => 'rules-exceed-work'];
            }
            $now = CarbonImmutable::now('UTC');
            $values = [
                'advance_basis_points' => $rules->advanceBasisPoints, 'recovery_basis_points' => $rules->recoveryBasisPoints,
                'retention_limit_basis_points' => $rules->retentionLimitBasisPoints, 'completion_release_basis_points' => $rules->completionReleaseBasisPoints,
                'has_vat' => $rules->vat !== null, 'vat_basis_points' => $rules->vat['basis_points'] ?? null,
                'vat_after_recovery' => $rules->vat['after_recovery'] ?? null, 'vat_after_retention' => $rules->vat['after_retention'] ?? null,
                'deductions' => json_encode($rules->deductions, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE),
                'set_by_customer_account_id' => $context['actor']->id, 'updated_at' => $now,
            ];
            // The contract row is locked, so one draft never gets two sets of rules.
            DB::table('contract_payment_rules')->updateOrInsert(
                ['contract_id' => $contractId, 'rules_version' => 1],
                static fn (bool $exists): array => $exists ? $values : ['id' => (string) Str::uuid(), 'created_at' => $now, ...$values],
            );
            $this->touch($contractId, $now);
            $this->event('contracts.draft.payment-rules-set', $contractId, (string) $contract->owner_company_id, (string) $contract->project_id, ['actor_customer_account_id' => $context['actor']->id], $now);

            return ['status' => 'ok', 'data' => $this->workspace($this->fresh($context))];
        });

        return $result;
    }

    /**
     * The exact content both parties confirm when signing: terms file, money terms, payment rules and every BOQ line.
     *
     * @return array{digest:string,contract_value_minor:int,line_count:int}
     */
    public static function contentDigest(object $contract): array
    {
        $lines = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->business_version)
            ->orderBy('item_code')->get(['item_code', 'description', 'discipline', 'unit', 'contracted_quantity', 'unit_rate_minor', 'location']);
        $total = 0;
        $canonical = [];
        foreach ($lines as $line) {
            $total += $line->unit_rate_minor === null ? 0 : Money::lineAmountMinor((string) $line->contracted_quantity, (int) $line->unit_rate_minor);
            $canonical[] = [$line->item_code, $line->description, $line->discipline, $line->unit, (string) $line->contracted_quantity, $line->unit_rate_minor === null ? null : (int) $line->unit_rate_minor, $line->location];
        }
        $rules = ContractPaymentRules::forContract((string) $contract->id, (int) $contract->retention_basis_points);
        $payload = json_encode([
            'contract_id' => $contract->id, 'business_version' => (int) $contract->business_version, 'terms_file_version_id' => $contract->terms_file_version_id,
            'currency' => $contract->currency, 'retention_basis_points' => (int) $contract->retention_basis_points,
            'payment_period_days' => $contract->payment_period_days === null ? null : (int) $contract->payment_period_days,
            'completion_date' => $contract->completion_date === null ? null : substr((string) $contract->completion_date, 0, 10), 'lines' => $canonical,
            // Left out when there are none, so contracts signed before spec 363 keep the fingerprint they were signed with.
            ...($rules === null ? [] : ['payment_rules' => $rules->toArray()]),
        ], JSON_THROW_ON_ERROR);

        return ['digest' => hash('sha256', $payload), 'contract_value_minor' => $total, 'line_count' => count($canonical)];
    }

    /**
     * @param  array{actor:CustomerAccount,contract:object,role:string,manager:bool}  $context
     * @return array<string,mixed>
     */
    public function workspace(array $context): array
    {
        $contract = $context['contract'];
        $lines = DB::table('contract_work_items')->where('contract_id', $contract->id)->where('contract_business_version', $contract->business_version)
            ->orderBy('item_code')->get();
        $items = [];
        $missingRate = false;
        foreach ($lines as $line) {
            $amount = $line->unit_rate_minor === null ? null : Money::lineAmountMinor((string) $line->contracted_quantity, (int) $line->unit_rate_minor);
            $missingRate = $missingRate || $line->unit_rate_minor === null;
            $items[] = [
                'item_code' => $line->item_code, 'description' => $line->description, 'discipline' => $line->discipline, 'unit' => $line->unit,
                'quantity' => rtrim(rtrim((string) $line->contracted_quantity, '0'), '.'), 'unit_rate_minor' => $line->unit_rate_minor === null ? null : (int) $line->unit_rate_minor,
                'line_amount_minor' => $amount, 'location' => $line->location,
            ];
        }
        $digest = self::contentDigest($contract);
        $retention = Money::basisPointShareMinor($digest['contract_value_minor'], (int) $contract->retention_basis_points);
        $slaConfigured = DB::table('contract_site_inspection_sla_terms')->where('contract_id', $contract->id)->where('contract_business_version', $contract->business_version)->exists();
        $blockers = [];
        if ($lines->isEmpty()) {
            $blockers[] = 'boq-empty';
        } elseif ($missingRate) {
            $blockers[] = 'boq-line-missing-rate';
        }
        if ($contract->currency === null || $contract->payment_period_days === null || $contract->completion_date === null) {
            $blockers[] = 'commercial-terms-missing';
        }
        $rules = ContractPaymentRules::forContract((string) $contract->id, (int) $contract->retention_basis_points);
        $signed = DB::table('contract_signatures')->where('contract_id', $contract->id)->where('business_version', $contract->business_version)
            ->orderBy('confirmed_at')->orderBy('created_at')->get(['role_reference', 'customer_account_id', 'content_digest', 'confirmed_at']);
        // A draft one party signed before spec 363 finishes the way it started; every other draft needs the rules first.
        if ($rules === null && $signed->isEmpty()) {
            $blockers[] = 'payment-rules-missing';
        }
        if (! $slaConfigured) {
            $blockers[] = 'inspection-sla-not-configured';
        }
        // One entry per party: the signature on the current content if there is one, otherwise the latest older one.
        $signatures = $signed->groupBy('role_reference')->map(static function ($rows) use ($digest): array {
            $row = $rows->firstWhere('content_digest', $digest['digest']) ?? $rows->last();

            return [
                'role' => $row->role_reference, 'account_id' => $row->customer_account_id, 'matches_current_content' => hash_equals((string) $row->content_digest, $digest['digest']),
                'confirmed_at' => CarbonImmutable::parse((string) $row->confirmed_at, 'UTC')->toAtomString(),
            ];
        })->values()->all();

        return [
            'contract_id' => $contract->id, 'tender_id' => $contract->tender_package_id, 'project_id' => $contract->project_id, 'state' => $contract->state,
            'business_version' => (int) $contract->business_version, 'awarded_company_id' => $contract->awarded_company_id,
            'awarded_company_label' => (string) DB::table('companies')->where('id', $contract->awarded_company_id)->value('label'),
            'currency' => $contract->currency, 'retention_basis_points' => (int) $contract->retention_basis_points,
            'payment_period_days' => $contract->payment_period_days === null ? null : (int) $contract->payment_period_days,
            'completion_date' => $contract->completion_date === null ? null : substr((string) $contract->completion_date, 0, 10),
            'payment_rules' => $rules?->toArray(),
            'items' => $items,
            'totals' => ['contract_value_minor' => $digest['contract_value_minor'], 'retention_minor' => $retention, 'line_count' => $digest['line_count']],
            'content_digest' => $digest['digest'],
            'signing_blockers' => $blockers,
            'signatures' => $signatures,
            'viewer' => [
                'account_id' => $context['actor']->id, 'role' => $context['role'],
                'can_edit' => $contract->state === 'Draft' && $context['manager'] && ! $slaConfigured,
                'can_edit_terms' => $contract->state === 'Draft' && $context['manager'],
                'can_configure_sla' => $contract->state === 'Draft' && $context['manager'] && $lines->isNotEmpty() && ! $missingRate,
                'sla_configured' => $slaConfigured,
            ],
        ];
    }

    /**
     * @return array{actor:CustomerAccount,contract:object,role:string,manager:bool}|string a denial status when not allowed
     */
    public function context(User $user, string $contractId, bool $lock, bool $managerOnly = false): array|string
    {
        $actor = $this->authority->customerAccountFor($user);
        $query = DB::table('contracts')->where('id', $contractId);
        $contract = ($lock ? $query->lockForUpdate() : $query)->first();
        if ($actor === null || $contract === null || ! in_array($actor->company_id, [$contract->owner_company_id, $contract->awarded_company_id], true)) {
            return 'inaccessible';
        }
        $scope = ScopedGrantScope::contract((string) $contract->project_id, $contractId);
        $roleFor = fn (string $permission, array $roles): ?string => $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, $permission, $scope, AppointmentRequirement::None, now(), $roles, phase: 'Contracts', recordState: (string) $contract->state,
        ))[0] ?? null;

        $manager = $actor->company_id === $contract->owner_company_id ? $roleFor('contract.draft.manage', self::MANAGER_ROLES) : null;
        $role = $manager ?? $roleFor('contract.sign', ['owner-ceo', 'contractor-director'])
            ?? ($actor->company_id === $contract->owner_company_id ? $roleFor('contract.draft.read', self::READER_ROLES) : null);
        if ($role === null || ($managerOnly && $manager === null)) {
            return 'denied';
        }

        return ['actor' => $actor, 'contract' => $contract, 'role' => $role, 'manager' => $manager !== null];
    }

    /**
     * @param  array{actor:CustomerAccount,contract:object,role:string,manager:bool}  $context
     * @return array{actor:CustomerAccount,contract:object,role:string,manager:bool}
     */
    private function fresh(array $context): array
    {
        $context['contract'] = DB::table('contracts')->where('id', $context['contract']->id)->first() ?? $context['contract'];

        return $context;
    }

    private function authorizedForTender(CustomerAccount $actor, object $package): ?string
    {
        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'contract.draft.create', ScopedGrantScope::tender((string) $package->project_id, (string) $package->id),
            AppointmentRequirement::None, now(), self::MANAGER_ROLES, phase: 'Contracts', recordState: (string) $package->state,
        ))[0] ?? null;
    }

    private function contractForLetter(string $letterId): ?object
    {
        return DB::table('contracts')->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(accepted_loa_ref, '$.recordId')) = ?", [$letterId])->first(['id']);
    }

    private function touch(string $contractId, CarbonImmutable $now): void
    {
        DB::table('contracts')->where('id', $contractId)->update(['record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);
    }

    /** @param array<string,mixed> $payload */
    private function event(string $type, string $contractId, string $ownerCompanyId, string $projectId, array $payload, CarbonImmutable $at): void
    {
        DB::table('outbox_messages')->insert([
            'id' => (string) Str::uuid(), 'event_id' => (string) Str::uuid(), 'event_type' => $type, 'schema_version' => 1, 'aggregate_type' => 'contract',
            'aggregate_id' => $contractId, 'scope_company_id' => $ownerCompanyId, 'scope_project_id' => $projectId,
            'payload' => json_encode([...$payload, 'contract_id' => $contractId], JSON_THROW_ON_ERROR), 'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
        ]);
    }
}
