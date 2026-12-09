<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Forms\SiteFormValues;
use Illuminate\Support\Facades\DB;

/**
 * Poured concrete against the contract quantity, per BOQ line, in m³ (spec 343). Information only; nothing blocks.
 *  - lines: the current-version BOQ lines measured in m³ whose description mentions concrete, plus any line a pour
 *    permit or casting report names; matched across versions by item code;
 *  - requested / permitted: pour permits submitted / answered "pouring permitted" (their volume field);
 *  - poured: casting reports, trucks not marked rejected; accepted: quantities accepted on graded inspections;
 *  - each pour is matched to the permitted permits for the same BOQ line (or both without one) on its cast date,
 *    and marked when it poured more than they permitted or no permit matches;
 *  - over contract: poured above the contract quantity. It is marked only once the consultant sets a tolerance %
 *    for the contract; until then the figures are shown without a mark.
 */
final readonly class ConcreteQuantityTracker
{
    private const CUBIC = ['m3', 'm³', 'cum', 'cu.m', 'cu m', 'م3', 'م٣'];

    public function __construct(private SiteForms $forms) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forUser(User $user, string $contractId): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->forContract($contract) + ['canEdit' => $this->forms->actsAs($account, $contract, 'consultant')]];
    }

    /**
     * Sets or clears the over-contract tolerance (consultant site or resident engineer).
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function setTolerance(User $user, string $contractId, mixed $percent, int $version): array
    {
        if ($percent !== null && (! is_int($percent) && ! is_float($percent) || $percent < 0 || $percent > 100)) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($user, $contractId, $percent, $version): array {
            [$account, $contract] = $this->forms->context($user, $contractId, true);
            if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
                return ['status' => 'inaccessible'];
            }
            if (! $this->forms->actsAs($account, $contract, 'consultant')) {
                return ['status' => 'denied'];
            }
            $row = DB::table('contract_concrete_settings')->where('contract_id', $contract->id)->lockForUpdate()->first();
            if ((int) ($row->record_version ?? 0) !== $version) {
                return ['status' => 'conflict'];
            }
            $values = [
                'over_tolerance_percent' => $percent === null ? null : round((float) $percent, 2),
                'updated_by_customer_account_id' => $account->id, 'updated_by_company_id' => $account->company_id,
                'record_version' => $version + 1, 'updated_at' => now(),
            ];
            if ($row === null) {
                DB::table('contract_concrete_settings')->insert($values + ['contract_id' => $contract->id, 'project_id' => $contract->projectId, 'created_at' => now()]);
            } else {
                DB::table('contract_concrete_settings')->where('contract_id', $contract->id)->update($values);
            }

            return ['status' => 'saved', 'result' => $this->forContract($contract) + ['canEdit' => true]];
        });
    }

    public static function isCubic(?string $unit): bool
    {
        return $unit !== null && in_array(mb_strtolower(trim($unit)), self::CUBIC, true);
    }

    /** @return array<string,mixed> */
    public function forContract(SiteContractSnapshot $contract): array
    {
        $setting = DB::table('contract_concrete_settings')->where('contract_id', $contract->id)->first();
        $tolerance = $setting?->over_tolerance_percent === null ? null : (float) $setting->over_tolerance_percent;
        $items = DB::table('contract_work_items')->where('contract_id', $contract->id)
            ->where('contract_business_version', $contract->businessVersion)->orderBy('item_code')
            ->get(['id', 'item_code', 'description', 'unit', 'contracted_quantity']);
        $codeById = DB::table('contract_work_items')->where('contract_id', $contract->id)->pluck('item_code', 'id')->all();
        $lines = [];
        foreach ($items as $item) {
            if (self::isCubic($item->unit) && preg_match('/concrete|خرسان/iu', (string) $item->description) === 1) {
                $lines[(string) $item->item_code] = $this->line($item);
            }
        }
        $permitDefinition = SiteFormCatalogue::find('pour-permit');
        $castDefinition = SiteFormCatalogue::find('casting-report');
        $codeOf = static function (array $definition, array $content) use ($codeById): ?string {
            $ids = SiteFormValues::workItemIds($definition['sections']['content'], $content);

            return $ids === [] ? null : ($codeById[$ids[0]] ?? null);
        };
        $forms = DB::table('site_forms')->where('contract_id', $contract->id)->whereIn('form_type', ['pour-permit', 'casting-report'])
            ->where('state', '!=', 'draft')->orderBy('form_number')->get(['form_type', 'form_number', 'content', 'reply']);
        $permitted = [];
        foreach ($forms->where('form_type', 'pour-permit') as $row) {
            $content = (array) json_decode((string) $row->content, true);
            $reply = $row->reply === null ? [] : (array) json_decode((string) $row->reply, true);
            $code = $permitDefinition === null ? null : $codeOf($permitDefinition, $content);
            $volume = is_numeric($content['volume'] ?? null) ? max(0.0, (float) $content['volume']) : 0.0;
            if ($code !== null) {
                $lines[$code] ??= $this->line($items->firstWhere('item_code', $code), $code);
                $lines[$code]['requested'] = round($lines[$code]['requested'] + $volume, 2);
            }
            if (($reply['decision'] ?? null) === 'permitted') {
                if ($code !== null) {
                    $lines[$code]['permitted'] = round($lines[$code]['permitted'] + $volume, 2);
                }
                $key = ($code ?? '').'|'.(is_string($content['proposedDate'] ?? null) ? $content['proposedDate'] : '');
                $permitted[$key] ??= ['volume' => 0.0, 'numbers' => []];
                $permitted[$key]['volume'] += $volume;
                $permitted[$key]['numbers'][] = (int) $row->form_number;
            }
        }
        $pours = [];
        $withoutLine = 0;
        foreach ($forms->where('form_type', 'casting-report') as $row) {
            $content = (array) json_decode((string) $row->content, true);
            $code = $castDefinition === null ? null : $codeOf($castDefinition, $content);
            $poured = 0.0;
            $rejected = 0.0;
            foreach ((array) ($content['trucks'] ?? []) as $truck) {
                if (is_array($truck) && is_numeric($truck['volume'] ?? null)) {
                    $volume = max(0.0, (float) $truck['volume']);
                    ($truck['accepted'] ?? null) === 'no' ? $rejected += $volume : $poured += $volume;
                }
            }
            $date = is_string($content['castDate'] ?? null) ? $content['castDate'] : null;
            $permit = $permitted[($code ?? '').'|'.($date ?? '')] ?? null;
            if ($code === null) {
                $withoutLine++;
            } else {
                $lines[$code] ??= $this->line($items->firstWhere('item_code', $code), $code);
                $lines[$code]['poured'] = round($lines[$code]['poured'] + $poured, 2);
                $lines[$code]['pours']++;
            }
            $pours[] = [
                'number' => (int) $row->form_number, 'castDate' => $date, 'code' => $code,
                'elements' => mb_substr(is_string($content['elements'] ?? null) ? $content['elements'] : '', 0, 200),
                'poured' => round($poured, 2), 'rejected' => round($rejected, 2),
                'permitted' => $permit === null ? null : round($permit['volume'], 2), 'permitNumbers' => $permit['numbers'] ?? [],
                'flag' => $permit === null ? 'noPermit' : ($poured > $permit['volume'] + 0.005 ? 'overPermit' : null),
            ];
        }
        $accepted = DB::table('site_accepted_quantities')->where('contract_id', $contract->id)->get(['contract_work_item_id', 'verified_quantity', 'unit']);
        foreach ($accepted as $row) {
            $code = $codeById[$row->contract_work_item_id] ?? null;
            if ($code !== null && isset($lines[$code]) && self::isCubic($row->unit)) {
                $lines[$code]['accepted'] = round($lines[$code]['accepted'] + (float) $row->verified_quantity, 2);
            }
        }
        foreach ($lines as &$line) {
            $quantity = $line['contractQuantity'];
            $line['usedPercent'] = $quantity === null || $quantity <= 0 ? null : round($line['poured'] / $quantity * 100, 1);
            $line['left'] = $quantity === null ? null : round($quantity - $line['poured'], 2);
            $line['overContract'] = $quantity !== null && $tolerance !== null && $line['poured'] > $quantity * (1 + $tolerance / 100) + 0.005;
        }
        unset($line);
        ksort($lines, SORT_NATURAL);
        usort($pours, static fn (array $a, array $b): int => [$b['castDate'], $b['number']] <=> [$a['castDate'], $a['number']]);

        return [
            'tolerancePercent' => $tolerance, 'recordVersion' => (int) ($setting->record_version ?? 0),
            'lines' => array_values($lines), 'pours' => $pours,
            'totals' => [
                'contractQuantity' => round(array_sum(array_map(static fn (array $l): float => $l['contractQuantity'] ?? 0.0, $lines)), 2),
                'poured' => round(array_sum(array_column($pours, 'poured')), 2),
                'withoutLine' => $withoutLine,
                'overPermit' => count(array_filter($pours, static fn (array $p): bool => $p['flag'] === 'overPermit')),
                'noPermit' => count(array_filter($pours, static fn (array $p): bool => $p['flag'] === 'noPermit')),
                'overContract' => count(array_filter($lines, static fn (array $l): bool => $l['overContract'])),
            ],
        ];
    }

    /** @return array<string,mixed> */
    private function line(?object $item, ?string $code = null): array
    {
        return [
            'code' => $item === null ? (string) $code : (string) $item->item_code,
            'description' => $item === null ? '' : mb_substr((string) $item->description, 0, 300),
            'unit' => $item?->unit === null ? null : (string) $item->unit,
            'inCurrentVersion' => $item !== null,
            'contractQuantity' => $item === null || $item->contracted_quantity === null ? null : round((float) $item->contracted_quantity, 2),
            'requested' => 0.0, 'permitted' => 0.0, 'poured' => 0.0, 'pours' => 0, 'accepted' => 0.0,
        ];
    }
}
