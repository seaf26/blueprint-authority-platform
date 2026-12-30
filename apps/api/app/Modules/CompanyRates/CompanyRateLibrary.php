<?php

namespace App\Modules\CompanyRates;

use App\Models\User;
use App\Modules\CompanyRates\WorkItems\WorkItemImport;
use App\Modules\CompanyRates\WorkItems\WorkItemTaxonomy;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * A company's private unit-rate library, its price build-ups and the output check against daily reports (spec 346;
 * owner answer 9 Dec: each company keeps its own, private). Everyone in the company reads them; the company
 * administrator and people holding a director, contracts manager or estimator role edit them. Nothing here is ever
 * read for, or shown to, another company.
 *
 * Owner answer 23 Dec 2026 (spec 366): storekeepers do not see unit prices, so the whole library is closed to a person
 * whose only role is one of CLOSED_ROLES. A second role, or being the company administrator, opens it as before.
 *
 * Spec 359 (owner answers 17 Dec): the same library is the company's work-items library, grouped Category → Subcategory
 * → Item in Arabic and English, starting from the Egypt starter set. Owners and consultants build BOQs from it too, so
 * their procurement manager, project manager and project director edit it as well.
 *
 * Spec 364 (owner decisions 23 Dec 2026): a contractor's site people and document controllers read the library without
 * its costs, and price build-ups are closed to them.
 */
final readonly class CompanyRateLibrary
{
    /** @var list<string> */
    public const EDITOR_ROLES = [
        'contractor-director', 'contractor-contracts-manager', 'contractor-estimator',
        'owner-procurement-manager', 'owner-project-manager', 'consultant-project-director',
    ];

    /** Jobs that never see the company's costs, unless the person also edits the library or is a Buyer. */
    private const COST_HIDDEN_ROLES = ['contractor-site-manager', 'contractor-site-engineer', 'contractor-document-controller'];

    /** @var list<string> */
    public const CLOSED_ROLES = ['contractor-storekeeper'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private OnboardingAdministration $administration,
        private WorkItemTaxonomy $taxonomy,
        private WorkItemImport $import,
    ) {}

    /**
     * Spec 359: the company's Category → Subcategory tree with item counts. The starter set is copied in on first read.
     *
     * @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'}
     */
    public function categories(User $user): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $this->taxonomy->ensureStarterSet($member['companyId']);

        return ['status' => 'ready', 'result' => $this->taxonomy->tree($member['companyId']) + ['canEdit' => $member['canEdit']]];
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'} */
    public function items(User $user): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }

        $items = array_values($this->itemRows($member['companyId']));
        if (! $member['canSeeCosts']) {
            $items = array_map(static fn (array $item): array => ['parts' => [], 'cost' => null] + $item, $items);
        }

        return ['status' => 'ready', 'result' => [
            'items' => $items, 'canEdit' => $member['canEdit'], 'canSeeCosts' => $member['canSeeCosts'],
        ]];
    }

    /**
     * Spec 359 part 2: add or change a category (level 'category') or subcategory (level 'subcategory'). Switched off,
     * never deleted; one that still has switched-on items cannot be switched off. Answers with the whole tree.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function saveGroup(User $user, string $level, ?string $id, mixed $input, int $expectedVersion): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $this->taxonomy->ensureStarterSet($member['companyId']);
        $status = $level === 'category'
            ? $this->taxonomy->saveCategory($member['companyId'], $member['accountId'], $id, $input, $expectedVersion)
            : $this->taxonomy->saveSubcategory($member['companyId'], $member['accountId'], $id, $input, $expectedVersion);

        return $status === 'saved'
            ? ['status' => 'saved', 'result' => $this->taxonomy->tree($member['companyId']) + ['canEdit' => true]]
            : ['status' => $status === 'missing' ? 'inaccessible' : $status];
    }

    /**
     * Spec 359 part 2: file up to 500 of the company's items under one switched-on subcategory.
     *
     * @param  list<string>  $itemIds
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function moveItems(User $user, array $itemIds, string $subcategoryId): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        if ($this->taxonomy->moveItems($member['companyId'], $member['accountId'], $itemIds, $subcategoryId) !== 'saved') {
            return ['status' => 'invalid'];
        }

        return ['status' => 'saved', 'result' => [
            'items' => array_values($this->itemRows($member['companyId'])),
        ] + $this->taxonomy->tree($member['companyId']) + ['canEdit' => true]];
    }

    /**
     * Spec 359 part 3: check Excel rows (save false) or save them all at once (save true, only when every row is fine).
     * A check answers with counts and the first ten problems; a save also answers with the items and the tree.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function importItems(User $user, mixed $columns, mixed $rows, bool $save): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $this->taxonomy->ensureStarterSet($member['companyId']);
        $outcome = $this->import->run($member['companyId'], $member['accountId'], $columns, $rows, $save);
        if ($outcome['status'] === 'invalid') {
            return $outcome;
        }
        if ($outcome['status'] === 'checked') {
            return ['status' => 'ready', 'result' => $outcome['result']];
        }

        return ['status' => 'saved', 'result' => $outcome['result'] + [
            'items' => array_values($this->itemRows($member['companyId'])),
        ] + $this->taxonomy->tree($member['companyId']) + ['canEdit' => true]];
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'invalid'|'conflict'|'duplicate'} */
    public function saveItem(User $user, ?string $itemId, mixed $input, int $expectedVersion): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $item = RateLibraryValues::normalizeItem($input);
        if ($item === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($member, $itemId, $item, $expectedVersion): array {
            $companyId = $member['companyId'];
            $now = now();
            $values = [
                'code' => $item['code'], 'description' => $item['description'], 'unit' => $item['unit'],
                'discipline' => $item['discipline'], 'crew' => $item['crew'], 'output_per_day' => $item['outputPerDay'],
                'notes' => $item['notes'], 'parts' => json_encode($item['parts'], JSON_THROW_ON_ERROR),
                'updated_by_account_id' => $member['accountId'], 'updated_at' => $now,
            ];
            $grouped = $item['grouped'];
            if ($grouped !== null) {
                $values += [
                    'subcategory_id' => $grouped['subcategoryId'], 'name_ar' => $grouped['nameAr'], 'name_en' => $grouped['nameEn'],
                    'description_ar' => $grouped['descriptionAr'], 'description_en' => $grouped['descriptionEn'],
                    'default_quantity' => $grouped['defaultQuantity'],
                ];
            } else {
                // The older one-description form: file the text under the language it is written in.
                $values[preg_match('/\p{Arabic}/u', $item['description']) === 1 ? 'description_ar' : 'description_en'] = $item['description'];
            }
            $sameCode = DB::table('company_rate_items')->where('company_id', $companyId)->where('code', $item['code'])
                ->when($itemId !== null, fn ($query) => $query->where('id', '!=', $itemId))->exists();
            if ($sameCode) {
                return ['status' => 'duplicate'];
            }
            $current = $itemId === null ? null
                : DB::table('company_rate_items')->where('id', $itemId)->where('company_id', $companyId)->lockForUpdate()->first();
            // Only a newly chosen subcategory must be switched on; an item may keep one that was switched off later.
            if ($grouped !== null && $grouped['subcategoryId'] !== null && $grouped['subcategoryId'] !== ($current->subcategory_id ?? null)
                && ! $this->taxonomy->isActiveSubcategory($companyId, $grouped['subcategoryId'])) {
                return ['status' => 'invalid'];
            }
            if ($itemId === null) {
                if ($expectedVersion !== 0) {
                    return ['status' => 'conflict'];
                }
                $itemId = (string) Str::uuid();
                DB::table('company_rate_items')->insert($values + [
                    'id' => $itemId, 'company_id' => $companyId, 'record_version' => 1,
                    'created_by_account_id' => $member['accountId'], 'created_at' => $now,
                ]);
            } else {
                $row = $current;
                if ($row === null) {
                    return ['status' => 'inaccessible'];
                }
                if ((int) $row->record_version !== $expectedVersion) {
                    return ['status' => 'conflict'];
                }
                DB::table('company_rate_items')->where('id', $itemId)->update($values + ['record_version' => $expectedVersion + 1]);
            }

            return ['status' => 'saved', 'result' => $this->itemRows($companyId, $itemId)[$itemId]];
        });
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'conflict'} */
    public function removeItem(User $user, string $itemId, int $expectedVersion): array
    {
        return $this->remove($user, 'company_rate_items', $itemId, $expectedVersion);
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'|'costsHidden'} */
    public function buildups(User $user): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canSeeCosts']) {
            return ['status' => 'costsHidden'];
        }
        $rows = DB::table('company_price_buildups')->where('company_id', $member['companyId'])->orderByDesc('updated_at')->get();
        $items = $this->itemRows($member['companyId']);

        return ['status' => 'ready', 'result' => [
            'buildups' => $rows->map(function (object $row) use ($items): array {
                $priced = $this->presentBuildup($row, $items);

                return [
                    'id' => $priced['id'], 'title' => $priced['title'], 'reference' => $priced['reference'],
                    'currency' => $priced['currency'], 'lineCount' => count($priced['lines']), 'total' => $priced['total'],
                    'unpriced' => $priced['unpriced'], 'updatedAt' => $priced['updatedAt'],
                ];
            })->values()->all(),
            'canEdit' => $member['canEdit'],
        ]];
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'|'costsHidden'} */
    public function buildup(User $user, string $buildupId): array
    {
        $member = $this->member($user);
        if ($member !== null && ! $member['canSeeCosts']) {
            return ['status' => 'costsHidden'];
        }
        $row = $member === null ? null
            : DB::table('company_price_buildups')->where('id', $buildupId)->where('company_id', $member['companyId'])->first();
        if ($member === null || $row === null) {
            return ['status' => 'inaccessible'];
        }
        $items = $this->itemRows($member['companyId']);

        return ['status' => 'ready', 'result' => $this->presentBuildup($row, $items) + [
            'canEdit' => $member['canEdit'], 'items' => array_values($items),
        ]];
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'invalid'|'conflict'} */
    public function saveBuildup(User $user, ?string $buildupId, mixed $input, int $expectedVersion): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $buildup = RateLibraryValues::normalizeBuildup($input);
        if ($buildup === null) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($member, $buildupId, $buildup, $expectedVersion): array {
            $companyId = $member['companyId'];
            $now = now();
            $values = [
                'title' => $buildup['title'], 'reference' => $buildup['reference'], 'currency' => $buildup['currency'],
                'overhead_pct' => $buildup['overheadPct'], 'profit_pct' => $buildup['profitPct'],
                'lines' => json_encode($buildup['lines'], JSON_THROW_ON_ERROR),
                'updated_by_account_id' => $member['accountId'], 'updated_at' => $now,
            ];
            if ($buildupId === null) {
                if ($expectedVersion !== 0) {
                    return ['status' => 'conflict'];
                }
                $buildupId = (string) Str::uuid();
                DB::table('company_price_buildups')->insert($values + [
                    'id' => $buildupId, 'company_id' => $companyId, 'record_version' => 1,
                    'created_by_account_id' => $member['accountId'], 'created_at' => $now,
                ]);
            } else {
                $row = DB::table('company_price_buildups')->where('id', $buildupId)->where('company_id', $companyId)->lockForUpdate()->first();
                if ($row === null) {
                    return ['status' => 'inaccessible'];
                }
                if ((int) $row->record_version !== $expectedVersion) {
                    return ['status' => 'conflict'];
                }
                DB::table('company_price_buildups')->where('id', $buildupId)->update($values + ['record_version' => $expectedVersion + 1]);
            }
            $row = DB::table('company_price_buildups')->where('id', $buildupId)->first();
            $items = $this->itemRows($companyId);

            return ['status' => 'saved', 'result' => $this->presentBuildup($row, $items) + [
                'canEdit' => true, 'items' => array_values($items),
            ]];
        });
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'conflict'} */
    public function removeBuildup(User $user, string $buildupId, int $expectedVersion): array
    {
        return $this->remove($user, 'company_price_buildups', $buildupId, $expectedVersion);
    }

    /**
     * The company's own daily-report activities that name a rate item and a quantity, against that item's normal crew
     * output. Only the company's own reports on a contract it was awarded are read, so the norm never leaves the company.
     *
     * @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'}
     */
    public function outputCheck(User $user, ?string $contractId): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $contracts = DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('contracts.awarded_company_id', $member['companyId'])->orderBy('projects.label')
            ->get(['contracts.id', 'contracts.project_id', 'projects.label'])
            ->map(fn (object $row): array => ['id' => $row->id, 'projectId' => $row->project_id, 'project' => $row->label])->values()->all();
        $result = ['contracts' => $contracts, 'contractId' => null, 'rows' => [], 'summary' => []];
        if ($contractId === null) {
            return ['status' => 'ready', 'result' => $result];
        }
        if (! in_array($contractId, array_column($contracts, 'id'), true)) {
            return ['status' => 'inaccessible'];
        }
        $items = $this->itemRows($member['companyId']);
        $sheets = DB::table('site_daily_report_sheets as sheets')
            ->join('site_daily_reports as reports', 'reports.id', '=', 'sheets.daily_report_id')
            ->where('sheets.contract_id', $contractId)->where('sheets.author_company_id', $member['companyId'])
            ->orderByDesc('reports.report_date')
            ->get(['reports.id', 'reports.report_date', 'reports.state', 'sheets.content']);
        $rows = [];
        $summary = [];
        foreach ($sheets as $sheet) {
            $content = json_decode((string) $sheet->content, true);
            foreach (is_array($content) ? ($content['activities'] ?? []) : [] as $activity) {
                $itemId = $activity['rateItemId'] ?? null;
                $done = $activity['quantityDone'] ?? null;
                if (! is_string($itemId) || ! is_numeric($done)) {
                    continue;
                }
                $item = $items[$itemId] ?? null;
                $crews = max(1, (int) ($activity['crews'] ?? 1));
                $norm = $item !== null && $item['outputPerDay'] !== null ? round($item['outputPerDay'] * $crews, 3) : null;
                $rows[] = [
                    'reportId' => $sheet->id, 'date' => (string) $sheet->report_date, 'reportState' => $sheet->state,
                    'activity' => $activity['activity'] ?? null, 'location' => $activity['location'] ?? null,
                    'rateItemId' => $itemId, 'itemCode' => $item['code'] ?? null, 'itemDescription' => $item['description'] ?? null,
                    'itemMissing' => $item === null, 'unit' => $activity['unit'] ?? ($item['unit'] ?? null),
                    'quantityDone' => (float) $done, 'crews' => $crews, 'norm' => $norm,
                    'variancePct' => $norm ? round(((float) $done - $norm) / $norm * 100, 1) : null,
                ];
                if ($item !== null) {
                    $summary[$itemId] ??= ['rateItemId' => $itemId, 'code' => $item['code'], 'description' => $item['description'],
                        'unit' => $item['unit'], 'outputPerDay' => $item['outputPerDay'], 'quantity' => 0.0, 'crewDays' => 0, 'days' => 0];
                    $summary[$itemId]['quantity'] += (float) $done;
                    $summary[$itemId]['crewDays'] += $crews;
                    $summary[$itemId]['days']++;
                }
            }
        }
        foreach ($summary as &$line) {
            $line['quantity'] = round($line['quantity'], 3);
            $line['perCrewDay'] = round($line['quantity'] / $line['crewDays'], 3);
            $line['variancePct'] = $line['outputPerDay'] ? round(($line['perCrewDay'] - $line['outputPerDay']) / $line['outputPerDay'] * 100, 1) : null;
        }
        unset($line);

        return ['status' => 'ready', 'result' => ['contracts' => $contracts, 'contractId' => $contractId, 'rows' => $rows, 'summary' => array_values($summary)]];
    }

    /** @return array{accountId:string,companyId:string,canEdit:bool,canSeeCosts:bool}|null */
    private function member(User $user): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || in_array('Platform', $account->company->company_types ?? [], true)) {
            return null;
        }
        $now = now();
        $isAdministrator = $this->administration->companyAdministrator($user) !== null;
        $grants = DB::table('scoped_access_grants')->where('customer_account_id', $account->id)->where('company_id', $account->company_id);
        $roles = (clone $grants)->where('status', 'active')->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->distinct()->pluck('role_id')->all();
        if (! $isAdministrator && $roles !== [] && array_diff($roles, self::CLOSED_ROLES) === []) {
            return null;
        }
        $canEdit = $isAdministrator || array_intersect($roles, self::EDITOR_ROLES) !== [];
        // Such a job counts even after it ends, so the costs do not open up again when a contract closes.
        $canSeeCosts = $canEdit || in_array('contractor-buyer', $roles, true)
            || ! (clone $grants)->whereIn('role_id', self::COST_HIDDEN_ROLES)->exists();

        return [
            'accountId' => (string) $account->id, 'companyId' => (string) $account->company_id,
            'canEdit' => $canEdit, 'canSeeCosts' => $canSeeCosts,
        ];
    }

    /**
     * What each item needs in material, with no price in it, for the store page's suggested plan (spec 366) and the links
     * of spec 381. The caller has already checked that the person belongs to this company's stores or keeps its library.
     *
     * @return list<array{id:string,recordVersion:int,active:bool,code:string,name:string,unit:string,parts:list<array{kind:string,name:string,unit:string,quantity:float,wastePct:float}>}>
     */
    public function materialNeeds(string $companyId): array
    {
        return array_map(static fn (array $item): array => [
            'id' => $item['id'], 'recordVersion' => $item['recordVersion'], 'active' => $item['active'],
            'code' => (string) $item['code'],
            // Both languages when the library has both, so each reader sees their own.
            'name' => $item['nameEn'] !== null && $item['nameAr'] !== null && $item['nameEn'] !== $item['nameAr'] ? $item['nameEn'].' | '.$item['nameAr'] : (string) $item['description'],
            'unit' => (string) $item['unit'],
            'parts' => array_map(static fn (array $part): array => [
                'kind' => (string) ($part['kind'] ?? ''), 'name' => (string) ($part['name'] ?? ''), 'unit' => (string) ($part['unit'] ?? ''),
                'quantity' => (float) ($part['quantity'] ?? 0), 'wastePct' => (float) ($part['wastePct'] ?? 0),
            ], array_values($item['parts'])),
        ], array_values($this->itemRows($companyId)));
    }

    /**
     * The company's rate items, by id, each with its worked-out direct cost per unit.
     *
     * @return array<string,array<string,mixed>>
     */
    private function itemRows(string $companyId, ?string $onlyId = null): array
    {
        $rows = DB::table('company_rate_items')->where('company_id', $companyId)
            ->when($onlyId !== null, fn ($query) => $query->where('id', $onlyId))->orderBy('code')->get();
        $items = [];
        foreach ($rows as $row) {
            $parts = json_decode((string) $row->parts, true);
            $parts = is_array($parts) ? $parts : [];
            $items[(string) $row->id] = [
                'id' => (string) $row->id, 'code' => $row->code, 'description' => $row->description, 'unit' => $row->unit,
                'discipline' => $row->discipline, 'crew' => $row->crew,
                'outputPerDay' => $row->output_per_day === null ? null : (float) $row->output_per_day,
                'notes' => $row->notes, 'parts' => $parts, 'cost' => RateLibraryValues::cost($parts),
                'subcategoryId' => $row->subcategory_id === null ? null : (string) $row->subcategory_id,
                'nameAr' => $row->name_ar, 'nameEn' => $row->name_en,
                'descriptionAr' => $row->description_ar, 'descriptionEn' => $row->description_en,
                'defaultQuantity' => $row->default_quantity === null ? null : (float) $row->default_quantity,
                'active' => (bool) $row->is_active,
                'recordVersion' => (int) $row->record_version, 'updatedAt' => (string) $row->updated_at,
            ];
        }

        return $items;
    }

    /**
     * @param  array<string,array<string,mixed>>  $items
     * @return array<string,mixed>
     */
    private function presentBuildup(object $row, array $items): array
    {
        $lines = json_decode((string) $row->lines, true);
        $buildup = [
            'title' => $row->title, 'reference' => $row->reference, 'currency' => $row->currency,
            'overheadPct' => (float) $row->overhead_pct, 'profitPct' => (float) $row->profit_pct, 'lines' => is_array($lines) ? $lines : [],
        ];
        /** @var array<string,array{code:string,unit:string,cost:array{total:float}}> $items */
        $priced = RateLibraryValues::price($buildup, $items);

        // $priced first: its lines carry the worked-out rates and amounts, and the left side of + wins.
        return ['id' => (string) $row->id] + $priced + $buildup + [
            'recordVersion' => (int) $row->record_version, 'updatedAt' => (string) $row->updated_at,
        ];
    }

    /** @return array{status:'saved',result:array<string,mixed>}|array{status:'denied'|'inaccessible'|'conflict'} */
    private function remove(User $user, string $table, string $id, int $expectedVersion): array
    {
        $member = $this->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($member, $table, $id, $expectedVersion): array {
            $row = DB::table($table)->where('id', $id)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($row === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $row->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            DB::table($table)->where('id', $id)->delete();

            return ['status' => 'saved', 'result' => ['id' => $id, 'removed' => true]];
        });
    }
}
