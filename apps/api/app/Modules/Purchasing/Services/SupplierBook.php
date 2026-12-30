<?php

namespace App\Modules\Purchasing\Services;

use App\Models\User;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Part 1 of Purchasing (spec 364): the company's private supplier list and its buying rules. Directors and Buyers read;
 * both edit suppliers; only a Director changes the rules.
 */
final readonly class SupplierBook
{
    private const SUPPLIER_TEXTS = ['sells' => 300, 'contactName' => 120, 'phone' => 40, 'taxRegistrationNumber' => 40, 'notes' => 1000];

    private const SUPPLIER_KEYS = ['active', 'contactName', 'email', 'name', 'notes', 'paymentDays', 'phone', 'sells', 'taxRegistrationNumber'];

    public const DEFAULT_SUPPLIERS_TO_ASK = 3;

    /** EGP 1,000,000,000, in piastres. */
    private const MAX_LIMIT_MINOR = 100_000_000_000;

    public function __construct(private PurchasingAccess $access, private PurchasingHistory $history) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user): array
    {
        $member = $this->access->company($user);

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ready', 'result' => $this->present($member)];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function saveSupplier(User $user, ?string $supplierId, mixed $input, int $version): array
    {
        $member = $this->access->company($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $values = $this->supplierValues($input);
        if ($values === null) {
            return ['status' => 'invalid'];
        }
        try {
            return DB::transaction(function () use ($member, $supplierId, $values, $version): array {
                $now = now();
                if ($supplierId === null) {
                    if ($version !== 0) {
                        return ['status' => 'conflict'];
                    }
                    $supplierId = (string) Str::uuid();
                    DB::table('purchasing_suppliers')->insert($values + [
                        'id' => $supplierId, 'company_id' => $member['companyId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
                    ]);
                    $this->history->record($member['companyId'], 'supplier', $supplierId, 'added', ['name' => $values['name']], $member['accountId']);

                    return ['status' => 'ready', 'result' => $this->present($member)];
                }
                $row = DB::table('purchasing_suppliers')->where('id', $supplierId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
                if ($row === null) {
                    return ['status' => 'inaccessible'];
                }
                if ((int) $row->record_version !== $version) {
                    return ['status' => 'conflict'];
                }
                DB::table('purchasing_suppliers')->where('id', $supplierId)->update($values + ['record_version' => $version + 1, 'updated_at' => $now]);
                $changed = array_values(array_filter(array_keys($values), static fn (string $key): bool => (string) $row->{$key} !== (string) (is_bool($values[$key]) ? (int) $values[$key] : $values[$key])));
                $this->history->record($member['companyId'], 'supplier', $supplierId, 'changed', ['fields' => $changed], $member['accountId']);

                return ['status' => 'ready', 'result' => $this->present($member)];
            });
        } catch (UniqueConstraintViolationException) {
            return ['status' => 'duplicate-name'];
        }
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function saveRules(User $user, mixed $input, int $version): array
    {
        $member = $this->access->company($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true)) {
            return ['status' => 'denied'];
        }
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        $limit = $input['buyerLimitMinor'] ?? null;
        $ask = $input['suppliersToAsk'] ?? null;
        // Spec 382: the company's own VAT rates. Empty means not set yet; the app never fills one in.
        $vat = array_map(static fn (string $key): string|false|null => OrderSums::typedPercent($input[$key] ?? null), ['vat_materials_percent' => 'vatMaterialsPercent', 'vat_delivery_percent' => 'vatDeliveryPercent']);
        if ($keys !== ['buyerLimitMinor', 'suppliersToAsk', 'vatDeliveryPercent', 'vatMaterialsPercent'] || in_array(false, $vat, true) || ! is_int($ask) || $ask < 1 || $ask > 10
            || ($limit !== null && (! is_int($limit) || $limit < 0 || $limit > self::MAX_LIMIT_MINOR))) {
            return ['status' => 'invalid'];
        }
        try {
            return DB::transaction(function () use ($member, $limit, $ask, $vat, $version): array {
                $row = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->lockForUpdate()->first();
                if ((int) ($row->record_version ?? 0) !== $version) {
                    return ['status' => 'conflict'];
                }
                $now = now();
                $values = $vat + ['buyer_limit_minor' => $limit, 'suppliers_to_ask' => $ask, 'record_version' => $version + 1, 'updated_at' => $now];
                if ($row === null) {
                    DB::table('purchasing_rules')->insert($values + ['company_id' => $member['companyId'], 'currency' => 'EGP', 'created_at' => $now]);
                } else {
                    DB::table('purchasing_rules')->where('company_id', $member['companyId'])->update($values);
                }
                $this->history->record($member['companyId'], 'rules', $member['companyId'], 'changed', [
                    'from' => ['buyerLimitMinor' => $row?->buyer_limit_minor, 'suppliersToAsk' => $row?->suppliers_to_ask, 'vat' => [$row?->vat_materials_percent, $row?->vat_delivery_percent]],
                    'to' => ['buyerLimitMinor' => $limit, 'suppliersToAsk' => $ask, 'vat' => array_values($vat)],
                ], $member['accountId']);

                return ['status' => 'ready', 'result' => $this->present($member)];
            });
        } catch (UniqueConstraintViolationException) {
            // Two Directors saved the first rules at the same moment.
            return ['status' => 'conflict'];
        }
    }

    /** @return array<string,mixed>|null */
    private function supplierValues(mixed $input): ?array
    {
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        if ($keys !== self::SUPPLIER_KEYS || ! is_bool($input['active'])) {
            return null;
        }
        $name = PurchasingText::clean($input['name'], 160, true);
        $email = PurchasingText::clean($input['email'], 255);
        $days = $input['paymentDays'];
        if (! is_string($name) || $email === false || ($email !== null && filter_var($email, FILTER_VALIDATE_EMAIL) === false)
            || ($days !== null && (! is_int($days) || $days < 0 || $days > 365))) {
            return null;
        }
        $texts = [];
        foreach (self::SUPPLIER_TEXTS as $key => $max) {
            $texts[$key] = PurchasingText::clean($input[$key], $max, false, $key === 'notes');
            if ($texts[$key] === false) {
                return null;
            }
        }

        return [
            // One space between words, so the same name typed with extra spaces is still the same supplier.
            'name' => (string) preg_replace('/\s+/u', ' ', $name), 'sells' => $texts['sells'], 'contact_name' => $texts['contactName'], 'phone' => $texts['phone'], 'email' => $email,
            'payment_days' => $days, 'tax_registration_number' => $texts['taxRegistrationNumber'], 'notes' => $texts['notes'], 'is_active' => $input['active'],
        ];
    }

    /**
     * @param  array{accountId:string,companyId:string,jobs:list<string>}  $member
     * @return array<string,mixed>
     */
    private function present(array $member): array
    {
        $rules = DB::table('purchasing_rules')->where('company_id', $member['companyId'])->first();
        $suppliers = DB::table('purchasing_suppliers')->where('company_id', $member['companyId'])->orderByDesc('is_active')->orderBy('name')->get();
        $contracts = DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('contracts.awarded_company_id', $member['companyId'])->where('contracts.state', 'Active')->where('contracts.site_activation', 'Available')
            ->orderBy('projects.label')->get(['contracts.id', 'contracts.project_id', 'projects.label']);
        $reachable = DB::table('scoped_access_grants')->where('customer_account_id', $member['accountId'])->where('status', 'active')
            ->where('effective_from', '<=', now())->where('effective_until', '>', now())->whereNotNull('scope_contract_id')->pluck('scope_contract_id')->all();
        $counts = DB::table('purchasing_material_requests')->where('company_id', $member['companyId'])
            ->selectRaw("contract_id, count(*) as total, sum(status like 'waiting-%') as waiting, sum(status = 'approved') as approved")
            ->groupBy('contract_id')->get()->keyBy('contract_id');

        return [
            'canSetRules' => in_array(PurchasingAccess::DIRECTOR, $member['jobs'], true),
            'rules' => [
                'buyerLimitMinor' => ($rules->buyer_limit_minor ?? null) === null ? null : (int) $rules->buyer_limit_minor,
                'currency' => (string) ($rules->currency ?? 'EGP'),
                'suppliersToAsk' => (int) ($rules->suppliers_to_ask ?? self::DEFAULT_SUPPLIERS_TO_ASK),
                'vatMaterialsPercent' => OrderSums::percent($rules->vat_materials_percent ?? null),
                'vatDeliveryPercent' => OrderSums::percent($rules->vat_delivery_percent ?? null),
                'recordVersion' => (int) ($rules->record_version ?? 0),
                'updatedAt' => $rules === null ? null : Carbon::parse((string) $rules->updated_at)->toISOString(),
            ],
            'suppliers' => $suppliers->map(static fn (object $row): array => [
                'id' => (string) $row->id, 'name' => (string) $row->name, 'sells' => $row->sells, 'contactName' => $row->contact_name,
                'phone' => $row->phone, 'email' => $row->email, 'paymentDays' => $row->payment_days === null ? null : (int) $row->payment_days,
                'taxRegistrationNumber' => $row->tax_registration_number, 'notes' => $row->notes, 'active' => (bool) $row->is_active,
                'recordVersion' => (int) $row->record_version,
            ])->values()->all(),
            // Only contracts this person holds a job on, so every link opens.
            'contracts' => $contracts->filter(static fn (object $row): bool => in_array($row->id, $reachable, true))->map(static fn (object $row): array => [
                'contractId' => (string) $row->id, 'projectId' => (string) $row->project_id, 'project' => (string) $row->label,
                'requests' => (int) ($counts[$row->id]->total ?? 0), 'waiting' => (int) ($counts[$row->id]->waiting ?? 0),
                'approved' => (int) ($counts[$row->id]->approved ?? 0),
            ])->values()->all(),
        ];
    }
}
