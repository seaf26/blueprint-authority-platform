<?php

namespace App\Modules\Equipment;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Ramsey\Uuid\Uuid;
use stdClass;

/**
 * Bell lines about breakdowns and services (spec 376). Read straight from the records, each with a key that changes only
 * with the breakdown's or the service's next step, so nobody is told the same thing twice. Only the contractor's own
 * people get them, and a person's own step is not news to them.
 */
final readonly class EquipmentCareNotices
{
    private const SHOW_CLOSED_DAYS = 14;

    private const LIMIT = 30;

    private const COMPANY = '/dashboard/company/equipment';

    public function __construct(private EquipmentAccess $access, private EquipmentBookings $bookings, private EquipmentServiceCounts $counts) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        if (! in_array('Contractor', $account->company->company_types ?? [], true)) {
            return [];
        }
        $keeper = $this->access->looksAfterList($account);
        $team = $this->access->siteTeamContracts($account);
        $managed = $this->access->siteManagerContracts($account);

        return array_slice([...$this->breakdowns($account, $keeper, $team, $managed), ...$this->services($account, $keeper, $managed)], 0, self::LIMIT);
    }

    /**
     * @param  list<string>  $team
     * @param  list<string>  $managed
     * @return list<array<string,mixed>>
     */
    private function breakdowns(CustomerAccount $account, bool $keeper, array $team, array $managed): array
    {
        $rows = DB::table('equipment_breakdowns as breakdowns')->join('equipment_machines as machines', 'machines.id', '=', 'breakdowns.machine_id')
            ->leftJoin('contracts', 'contracts.id', '=', 'breakdowns.contract_id')->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('breakdowns.company_id', $account->company_id)
            ->where(fn (Builder $query) => $query->where('breakdowns.state', 'open')->orWhere(fn (Builder $fixed) => $fixed
                ->where('breakdowns.state', 'fixed')->where('breakdowns.updated_at', '>=', now()->subDays(self::SHOW_CLOSED_DAYS))))
            ->orderByDesc('breakdowns.updated_at')->limit(self::LIMIT)
            ->get(['breakdowns.*', 'machines.name', 'machines.code', 'contracts.project_id', 'projects.label as project']);
        $items = [];
        $item = static function (stdClass $row, string $step, string $at, bool $own, ?array $risk = null) use ($keeper, &$items): void {
            $contractId = $risk['contractId'] ?? $row->contract_id;
            $projectId = $risk['projectId'] ?? $row->project_id;
            $key = 'equipment-breakdown:'.$row->id.':'.$step.($risk === null ? '' : ':'.$risk['bookingId']);
            $items[] = [
                'id' => self::id($key), 'key' => $key,
                'kind' => 'equipment-breakdown', 'code' => 'equipment-breakdown-'.$step,
                'projectId' => (string) $projectId, 'projectLabel' => (string) ($risk['project'] ?? $row->project),
                'machineLabel' => $row->name.' '.$row->code,
                // The site opens its own Machines page; everyone else in the company opens the breakdowns.
                'targetPath' => ! $keeper && $own && $contractId !== null ? self::site((string) $projectId, (string) $contractId) : self::COMPANY.'/breakdowns',
                'readAt' => null, 'occurredAt' => $at,
            ];
        };
        $steps = DB::table('equipment_breakdown_steps')->whereIn('breakdown_id', $rows->pluck('id'))->whereIn('kind', EquipmentValues::CHOICES)
            ->orderBy('position')->get(['breakdown_id', 'kind', 'by_account_id', 'at'])->groupBy('breakdown_id');
        foreach ($rows as $row) {
            $own = in_array($row->contract_id, $team, true);
            $told = $own || $row->reported_by_account_id === $account->id;
            if ($row->state === 'fixed') {
                if ($told && $row->closed_by_account_id !== $account->id) {
                    $item($row, 'fixed', (string) $row->updated_at, $own);
                }

                continue;
            }
            // The first time this choice was made; later notes about the same choice are not news.
            $decided = $row->choice === null ? null : ($steps[$row->id] ?? collect())->firstWhere('kind', $row->choice);
            if ($told && $decided !== null && $decided->by_account_id !== $account->id) {
                $item($row, (string) $row->choice, (string) $decided->at, $own);
            }
            if ($keeper && $row->reported_by_account_id !== $account->id) {
                $item($row, 'reported', (string) $row->reported_at, $own);
            }
        }
        $open = $rows->where('state', 'open')->keyBy('machine_id');
        foreach ($managed === [] ? [] : $this->bookings->atRisk((string) $account->company_id, $open->keys()->all()) as $machineId => $risks) {
            foreach ($risks as $risk) {
                if (in_array($risk['contractId'], $managed, true) && $risk['contractId'] !== $open[$machineId]->contract_id) {
                    $item($open[$machineId], 'at-risk', (string) $open[$machineId]->reported_at, true, $risk);
                }
            }
        }

        return $items;
    }

    /**
     * @param  list<string>  $managed
     * @return list<array<string,mixed>>
     */
    private function services(CustomerAccount $account, bool $keeper, array $managed): array
    {
        $today = EquipmentValues::today();
        $items = [];
        $item = static function (stdClass $row, string $key, string $code, string $at, bool $company, ?string $on = null) use (&$items): void {
            $items[] = [
                'id' => self::id('equipment-service:'.$key), 'key' => 'equipment-service:'.$key, 'kind' => 'equipment-service', 'code' => 'equipment-service-'.$code,
                'projectId' => (string) $row->project_id, 'projectLabel' => (string) $row->project, 'machineLabel' => $row->name.' '.$row->code, 'serviceOn' => $on,
                'targetPath' => $company ? self::COMPANY.'/services' : self::site((string) $row->project_id, (string) $row->contract_id),
                'readAt' => null, 'occurredAt' => $at,
            ];
        };
        $machine = ['machines.id as machine_id', 'machines.name', 'machines.code', 'machines.ownership', 'machines.contract_id', 'contracts.project_id', 'projects.label as project'];
        $machines = DB::table('equipment_machines as machines')->leftJoin('contracts', 'contracts.id', '=', 'machines.contract_id')
            ->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')->where('machines.company_id', $account->company_id)->where('machines.on_list', true);
        $planned = (clone $machines)->join('equipment_services as services', 'services.machine_id', '=', 'machines.id')->where('services.state', 'planned')
            ->get([...$machine, 'services.id', 'services.from_on', 'services.until_on', 'services.planned_at', 'services.planned_by_account_id']);
        $coming = [];
        foreach ($planned as $row) {
            $from = substr((string) $row->from_on, 0, 10);
            $until = substr((string) $row->until_on, 0, 10);
            if ($until >= $today) {
                $coming[(string) $row->machine_id] = true;
                if (! $keeper && in_array($row->contract_id, $managed, true) && $row->planned_by_account_id !== $account->id) {
                    $item($row, 'day:'.$row->id.':'.$from, 'planned', (string) $row->planned_at, false, $from);
                }
            } elseif ($keeper) {
                $item($row, 'missed:'.$row->id.':'.$until, 'missed', self::startOf($until, 1), true, $until);
            }
        }
        if (! $keeper) {
            return $items;
        }
        $rows = $machines->get($machine)->keyBy('machine_id');
        foreach ($this->counts->of((string) $account->company_id, null, true) as $machineId => $one) {
            $count = $one['count'];
            $row = $rows[$machineId] ?? null;
            // Once its day is booked, "soon" has been dealt with; "due" is still said.
            if ($count === null || $row === null || $count['reachedOn'] === null || ($count['state'] === 'soon' && isset($coming[$machineId]))) {
                continue;
            }
            $at = max(self::startOf($count['reachedOn']), (string) $one['plan']?->created_at);
            $item($row, $machineId.':'.$one['last']['on'].':'.$count['state'], ($row->ownership === 'rented' ? 'rented-' : '').$count['state'], $at, true);
        }

        return $items;
    }

    /** One breakdown can give a person two lines, so each line has its own id to be marked read by. */
    private static function id(string $key): string
    {
        return Uuid::uuid5(Uuid::NAMESPACE_OID, $key)->toString();
    }

    private static function site(string $projectId, string $contractId): string
    {
        return '/dashboard/site/machines?projectId='.rawurlencode($projectId).'&contractId='.rawurlencode($contractId);
    }

    private static function startOf(string $date, int $daysLater = 0): string
    {
        return CarbonImmutable::parse($date, EquipmentValues::TIME_ZONE)->addDays($daysLater)->utc()->toDateTimeString();
    }
}
