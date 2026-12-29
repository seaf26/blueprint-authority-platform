<?php

namespace App\Modules\DailyWorkers;

use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use Illuminate\Support\Facades\DB;

/** Bell lines about daily-paid workers (spec 373), worked out from the records each time. None names a person or an amount. */
final readonly class WorkerReminders
{
    /** An unapproved day, and a person on two sites, are mentioned this long. */
    private const DAYS = 14;

    private const LIMIT = 15;

    public function __construct(private WorkerAccess $access, private CompanyPeopleAccess $people) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        if (! DB::table('company_hr_settings')->where('company_id', $companyId)->where('enabled', true)->exists()) {
            return [];
        }
        $viewer = $this->access->viewerFor($accountId, $companyId, $this->people->isHrOfficer($accountId, $companyId));

        return $viewer === null ? [] : [
            ...$this->days($companyId, $viewer['manages'], 'open', 'workers-to-approve'),
            ...$this->days($companyId, $viewer['ticks'], 'returned', 'workers-sent-back'),
            ...$this->twoSites($viewer),
            ...($viewer['isDirector'] ? $this->rates($companyId) : []),
        ];
    }

    /**
     * One line per site, about its oldest day. Today is not late yet; a day that was sent back is mentioned at once.
     *
     * @param  list<string>  $sites
     * @return list<array<string,mixed>>
     */
    private function days(string $companyId, array $sites, string $state, string $code): array
    {
        $today = $this->people->today();

        return $sites === [] ? [] : DB::table('company_worker_days as sheet')->join('projects as project', 'project.id', '=', 'sheet.project_id')
            ->where('sheet.company_id', $companyId)->whereIn('sheet.project_id', $sites)->where('sheet.state', $state)->where('sheet.record_version', '>', 0)
            ->where('sheet.day', $state === 'open' ? '<' : '<=', $today->toDateString())->where('sheet.day', '>=', $today->subDays(self::DAYS)->toDateString())
            ->orderBy('sheet.day')->get(['sheet.id', 'sheet.project_id', 'sheet.day', 'sheet.returned_at', 'project.label'])->unique('project_id')->take(self::LIMIT)
            ->map(fn (object $sheet): array => $this->line(
                (string) $sheet->id, 'workers-day:'.$sheet->id.':'.$state.($state === 'returned' ? ':'.$sheet->returned_at : ''), $code, self::page((string) $sheet->project_id, (string) $sheet->day),
                $state === 'returned' ? (string) $sheet->returned_at : $this->people->startOfNextDay((string) $sheet->day), (string) $sheet->day, (string) $sheet->label,
            ))->values()->all();
    }

    /**
     * The same person ticked at two sites on a day, while one of the two sheets can still be put right.
     *
     * @param  array{companyId:string,isHr:bool,manages:list<string>}  $viewer
     * @return list<array<string,mixed>>
     */
    private function twoSites(array $viewer): array
    {
        if (! $viewer['isHr'] && $viewer['manages'] === []) {
            return [];
        }
        $rows = DB::table('company_worker_ticks as tick')->join('company_worker_ticks as other', function ($join): void {
            $join->on('other.worker_id', '=', 'tick.worker_id')->on('other.day', '=', 'tick.day')->on('other.project_id', '!=', 'tick.project_id')->where('other.came', true);
        })->join('company_worker_days as sheet', 'sheet.id', '=', 'tick.worker_day_id')->join('company_worker_days as other_sheet', 'other_sheet.id', '=', 'other.worker_day_id')
            ->join('projects as project', 'project.id', '=', 'tick.project_id')->where('tick.company_id', $viewer['companyId'])->where('tick.came', true)
            ->where('tick.day', '>=', $this->people->today()->subDays(self::DAYS)->toDateString())->whereRaw("(sheet.state <> 'approved' OR other_sheet.state <> 'approved')")
            ->when(! $viewer['isHr'], static fn ($query) => $query->whereIn('tick.project_id', $viewer['manages']))
            ->orderByDesc('tick.day')->orderByRaw("sheet.state = 'approved'")->orderBy('tick.id')->limit(self::LIMIT * 10)
            ->get(['tick.id', 'tick.worker_id', 'tick.project_id', 'tick.day', 'project.label', 'tick.received_at', 'other.received_at as other_received_at']);

        return $rows->unique(static fn (object $row): string => $row->worker_id.$row->day)->take(self::LIMIT)->map(fn (object $row): array => $this->line(
            (string) $row->id, 'workers-two-sites:'.$row->worker_id.':'.$row->day, 'workers-two-sites', self::page((string) $row->project_id, (string) $row->day),
            max((string) $row->received_at, (string) $row->other_received_at), (string) $row->day, (string) $row->label,
        ))->values()->all();
    }

    /** @return list<array<string,mixed>> one line, whatever the number of trades that wait */
    private function rates(string $companyId): array
    {
        $rate = DB::table('company_worker_rates')->where('company_id', $companyId)->where('state', 'waiting')->orderByDesc('created_at')->orderByDesc('id')->first(['id', 'created_at', 'effective_from']);

        return $rate === null ? [] : [$this->line((string) $rate->id, 'workers-rate:'.$rate->id, 'workers-rate-waiting', '/dashboard/company/workers/rates', (string) $rate->created_at, (string) $rate->effective_from)];
    }

    private static function page(string $place, string $day): string
    {
        return '/dashboard/company/workers?place='.$place.'&day='.$day;
    }

    /** @return array<string,mixed> a company line: it belongs to no project */
    private function line(string $id, string $key, string $code, string $targetPath, string $occurredAt, string $day, string $place = ''): array
    {
        return [
            'id' => $id, 'key' => $key, 'kind' => 'workers', 'code' => $code, 'projectId' => null, 'projectLabel' => $place,
            'targetPath' => $targetPath, 'readAt' => null, 'occurredAt' => $occurredAt, 'day' => $day,
        ];
    }
}
