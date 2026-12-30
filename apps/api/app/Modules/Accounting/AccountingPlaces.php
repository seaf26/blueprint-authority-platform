<?php

namespace App\Modules\Accounting;

use App\Modules\Payments\Services\VariationClaims;
use App\Support\Money;
use Illuminate\Support\Facades\DB;

/** Where money belongs: a contract in the app, a project outside the app, or (null) the head office. */
final readonly class AccountingPlaces
{
    public const CURRENCY = 'EGP';

    /**
     * Every place of the company, by id.
     *
     * @return array<string,array{id:string,kind:string,label:string,client:?string,number:?string,active:bool,recordVersion:?int,contractValueMinor:?int}>
     */
    public function all(string $companyId): array
    {
        $places = [];
        $contracts = DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->leftJoin('companies as owner', 'owner.id', '=', 'contracts.owner_company_id')
            ->leftJoin('tender_packages as tender', 'tender.id', '=', 'contracts.tender_package_id')
            ->where('contracts.awarded_company_id', $companyId)->where('contracts.state', 'Active')
            ->where(fn ($query) => $query->whereNull('contracts.currency')->orWhere('contracts.currency', self::CURRENCY))
            ->orderBy('projects.label')->orderBy('contracts.created_at')
            ->get(['contracts.id', 'projects.label', 'owner.label as client', 'tender.package_number']);
        foreach ($contracts as $row) {
            $places[(string) $row->id] = ['id' => (string) $row->id, 'kind' => 'contract', 'label' => (string) $row->label, 'client' => $row->client,
                'number' => $row->package_number, 'active' => true, 'recordVersion' => null, 'contractValueMinor' => null];
        }
        foreach (DB::table('accounting_outside_projects')->where('company_id', $companyId)->orderBy('name')->get() as $row) {
            $places[(string) $row->id] = ['id' => (string) $row->id, 'kind' => 'outside', 'label' => (string) $row->name, 'client' => $row->client_name,
                'number' => null, 'active' => (bool) $row->is_active, 'recordVersion' => (int) $row->record_version,
                'contractValueMinor' => $row->contract_value_minor === null ? null : (int) $row->contract_value_minor];
        }

        return $places;
    }

    /**
     * The places whose money this person sees.
     *
     * @return array<string,array{id:string,kind:string,label:string,client:?string,number:?string,active:bool,recordVersion:?int,contractValueMinor:?int}>
     */
    public function visible(AccountingViewer $viewer): array
    {
        return array_filter($this->all($viewer->companyId), static fn (array $place): bool => $viewer->seesMoneyOf($place['id'], $place['kind'] === 'contract'));
    }

    public function isContract(?string $placeId): bool
    {
        return $placeId !== null && DB::table('contracts')->where('id', $placeId)->exists();
    }

    /**
     * The signed value: each signed quantity times its rate, with the approved variations its certificates can hold. Null
     * when a line has no quantity or rate.
     */
    public function contractValue(string $contractId): ?int
    {
        $lines = DB::table('contract_work_items as item')->join('contracts', 'contracts.id', '=', 'item.contract_id')
            ->where('item.contract_id', $contractId)->whereColumn('item.contract_business_version', 'contracts.business_version')
            ->get(['item.contracted_quantity', 'item.unit_rate_minor']);
        $total = 0;
        foreach ($lines as $line) {
            if ($line->contracted_quantity === null || $line->unit_rate_minor === null) {
                return null;
            }
            $total += Money::lineAmountMinor((string) $line->contracted_quantity, (int) $line->unit_rate_minor);
        }

        return $total > 0 ? $total + $this->variations($contractId) : null;
    }

    /** Variations are certified only on a contract with payment rules (spec 363), and only with a value the app can read. */
    private function variations(string $contractId): int
    {
        if (! DB::table('contract_payment_rules')->where('contract_id', $contractId)->exists()) {
            return 0;
        }

        return (int) DB::table('payment_variation_orders as variation')
            ->join('payment_variation_order_versions as version', function ($join): void {
                $join->on('version.variation_order_id', '=', 'variation.id')->on('version.business_version', '=', 'variation.current_business_version');
            })
            ->where('variation.contract_id', $contractId)->where('variation.state', VariationClaims::APPROVED)->get(['version.estimated_value', 'version.currency'])
            ->sum(static fn (object $one): int => VariationClaims::valueMinor((string) $one->estimated_value, (string) $one->currency, self::CURRENCY) ?? 0);
    }
}
