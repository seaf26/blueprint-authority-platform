<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Forms\SiteFormCatalogue;
use App\Modules\Site\Forms\SiteFormValues;
use App\Modules\Site\Itp\SiteItpRequirement;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * What the issued Inspection and Test Plan asks for against what was recorded (spec 341). Information only.
 *  - Inspection lines count inspection requests on the line's scope: accepted ones are done; submitted, claimed or
 *    sent back for correction are pending.
 *  - Form lines count that site form on the scope: answered or closed ones (or submitted, for a form nobody
 *    answers) are done; submitted ones waiting for the other side are pending. The answer itself (pass or fail) is
 *    left to the form and the quality report.
 *  - Pours are submitted casting reports on the scope, with the volume of the trucks not marked rejected.
 * Scope: a BOQ line matches by code (so it survives a new contract version); a prefix matches codes that start with
 * it; a discipline matches records whose BOQ line covers it (SiteDisciplineMap), inspection requests of that
 * discipline, casting reports without a BOQ line for Structural, and, for counting checks only, forms of the checked
 * type that name no BOQ line.
 */
final readonly class SiteItpCompliance
{
    private const IR_DONE = ['accepted'];

    private const IR_PENDING = ['submitted', 'claimed', 'correction-required'];

    public function __construct(private SiteForms $forms) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function forUser(User $user, string $contractId): array
    {
        [$account, $contract] = $this->forms->context($user, $contractId, false);
        if ($account === null || $contract === null || ! $this->forms->readsContract($account, $contract)) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->forContract($contract)];
    }

    /** @return array{plan:array<string,mixed>|null,today:string,lines:list<array<string,mixed>>,summary:array<string,int>} */
    public function forContract(SiteContractSnapshot $contract): array
    {
        $timeZone = (string) (DB::table('projects')->where('id', $contract->projectId)->value('timezone') ?: 'Africa/Cairo');
        $today = now($timeZone)->toDateString();
        $plan = DB::table('contract_itp_plans')->where('contract_id', $contract->id)->where('state', 'issued')->orderByDesc('version_number')->first();
        $summary = ['done' => 0, 'missing' => 0, 'overdue' => 0, 'notStarted' => 0];
        if ($plan === null) {
            return ['plan' => null, 'today' => $today, 'lines' => [], 'summary' => $summary];
        }
        $records = $this->records($contract, $timeZone);
        $lines = [];
        foreach ((array) json_decode((string) $plan->lines, true) as $line) {
            if (! is_array($line)) {
                continue;
            }
            $onScope = array_values(array_filter($records, fn (array $record): bool => $this->onScope($line, $record, false)));
            $checks = array_values(array_filter($records, fn (array $record): bool => $record['check'] === $line['check'] && $this->onScope($line, $record, true)));
            $pours = array_values(array_map(
                static fn (array $record): array => ['date' => $record['date'], 'volume' => $record['volume']],
                array_filter($onScope, static fn (array $record): bool => $record['volume'] !== null),
            ));
            $dates = array_column($onScope, 'date');
            $result = SiteItpRequirement::evaluate(
                $line,
                count(array_filter($checks, static fn (array $record): bool => $record['state'] === 'done')),
                count(array_filter($checks, static fn (array $record): bool => $record['state'] === 'pending')),
                $pours,
                $dates === [] ? null : min($dates),
                $today,
            );
            $summary[$result['status']]++;
            if ($result['overdue']) {
                $summary['overdue']++;
            }
            $lines[] = $line + $result;
        }

        return [
            'plan' => ['id' => (string) $plan->id, 'version' => (int) $plan->version_number, 'title' => (string) $plan->title,
                'issuedAt' => Carbon::parse((string) $plan->issued_at)->toISOString()],
            'today' => $today, 'lines' => $lines, 'summary' => $summary,
        ];
    }

    /**
     * Inspection requests, submitted site forms and casting reports of the contract, reduced to what the plan needs.
     *
     * @return list<array{check:string,code:string|null,trades:list<string>,date:string,state:string,volume:float|null,bare:bool}>
     */
    private function records(SiteContractSnapshot $contract, string $timeZone): array
    {
        $items = DB::table('contract_work_items')->where('contract_id', $contract->id)->get(['id', 'item_code', 'discipline'])
            ->keyBy('id');
        $day = static fn (mixed $at): string => Carbon::parse((string) $at)->setTimezone($timeZone)->toDateString();
        $records = [];
        $inspections = DB::table('site_inspection_requests')->where('contract_id', $contract->id)->whereNotNull('submitted_at')
            ->get(['contract_work_item_id', 'discipline', 'state', 'submitted_at']);
        foreach ($inspections as $row) {
            $item = $row->contract_work_item_id === null ? null : $items->get($row->contract_work_item_id);
            $state = in_array($row->state, self::IR_DONE, true) ? 'done' : (in_array($row->state, self::IR_PENDING, true) ? 'pending' : 'other');
            $records[] = [
                'check' => 'inspection', 'code' => $item === null ? null : (string) $item->item_code,
                'trades' => array_values(array_unique(array_merge([(string) $row->discipline], $item === null ? [] : SiteDisciplineMap::siteDisciplines((string) $item->discipline)))),
                'date' => $day($row->submitted_at), 'state' => $state, 'volume' => null, 'bare' => false,
            ];
        }
        $forms = DB::table('site_forms')->where('contract_id', $contract->id)->where('state', '!=', 'draft')->whereNotNull('submitted_at')
            ->get(['form_type', 'state', 'content', 'submitted_at']);
        foreach ($forms as $row) {
            $definition = SiteFormCatalogue::find((string) $row->form_type);
            if ($definition === null) {
                continue;
            }
            $content = (array) json_decode((string) $row->content, true);
            $fields = $definition['sections']['content'];
            $ids = SiteFormValues::workItemIds($fields, $content);
            $item = $ids === [] ? null : $items->get($ids[0]);
            $answered = in_array($row->state, ['answered', 'closed'], true) || $definition['responder'] === null;
            $isPour = $row->form_type === 'casting-report';
            $records[] = [
                'check' => (string) $row->form_type, 'code' => $item === null ? null : (string) $item->item_code,
                'trades' => $item !== null ? SiteDisciplineMap::siteDisciplines((string) $item->discipline) : ($isPour ? ['Structural'] : []),
                'date' => $isPour && is_string($content['castDate'] ?? null) && preg_match('/\A\d{4}-\d{2}-\d{2}\z/', $content['castDate']) === 1
                    ? $content['castDate'] : $day($row->submitted_at),
                'state' => $answered ? 'done' : 'pending', 'volume' => $isPour ? $this->pouredVolume($content) : null,
                'bare' => $item === null && ! $isPour,
            ];
        }

        return $records;
    }

    /** @param  array<string,mixed>  $content */
    private function pouredVolume(array $content): float
    {
        $total = 0.0;
        foreach ((array) ($content['trucks'] ?? []) as $truck) {
            if (is_array($truck) && ($truck['accepted'] ?? null) !== 'no' && is_numeric($truck['volume'] ?? null)) {
                $total += max(0.0, (float) $truck['volume']);
            }
        }

        return round($total, 2);
    }

    /**
     * @param  array<string,mixed>  $line
     * @param  array{check:string,code:string|null,trades:list<string>,bare:bool}  $record
     */
    private function onScope(array $line, array $record, bool $counting): bool
    {
        return match ($line['scope']) {
            'line' => $record['code'] !== null && $record['code'] === $line['workItemCode'],
            'prefix' => $record['code'] !== null && str_starts_with($record['code'], (string) $line['codePrefix']),
            'discipline' => in_array($line['discipline'], $record['trades'], true) || $counting && $record['bare'],
            default => false,
        };
    }
}
