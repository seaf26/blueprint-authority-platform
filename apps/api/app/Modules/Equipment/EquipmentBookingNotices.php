<?php

namespace App\Modules\Equipment;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * Bell lines about bookings (spec 375): a new request to whoever looks after the list; the answer and the sending to the
 * Site Manager; the sending also to the Site Engineer; a machine kept past its last day to both sides. Read straight from
 * the bookings, so a line drops out when the booking moves on. Only the contractor's own people get them.
 */
final readonly class EquipmentBookingNotices
{
    private const SHOW_ANSWER_DAYS = 14;

    private const LIMIT = 30;

    public function __construct(private EquipmentAccess $access) {}

    /** @return list<array<string,mixed>> */
    public function bellItems(CustomerAccount $account): array
    {
        $keeper = $this->access->looksAfterList($account);
        $managed = $this->access->siteManagerContracts($account);
        $team = $this->access->siteTeamContracts($account);
        if (! $keeper && $team === []) {
            return [];
        }
        $today = EquipmentValues::today();
        $since = now()->subDays(self::SHOW_ANSWER_DAYS);
        $rows = DB::table('equipment_bookings as bookings')->join('contracts', 'contracts.id', '=', 'bookings.contract_id')
            ->join('projects', 'projects.id', '=', 'contracts.project_id')->leftJoin('equipment_machines as machines', 'machines.id', '=', 'bookings.machine_id')
            ->where('bookings.company_id', $account->company_id)
            ->where(function (Builder $query) use ($keeper, $managed, $team, $today, $since): void {
                if ($keeper) {
                    $query->orWhere('bookings.state', 'asked');
                }
                $query->orWhere(fn (Builder $answer) => $answer->whereIn('bookings.contract_id', $managed)->whereIn('bookings.state', ['approved', 'refused'])->where('bookings.decided_at', '>=', $since))
                    ->orWhere(fn (Builder $sent) => $sent->whereIn('bookings.contract_id', $team)->where('bookings.state', 'sent'))
                    ->orWhere(fn (Builder $late) => $late->where('bookings.state', 'arrived')->where('bookings.until_on', '<', $today)
                        ->when(! $keeper, fn (Builder $own) => $own->whereIn('bookings.contract_id', $managed)));
            })
            // A person's own step is not news to them.
            ->where(fn (Builder $query) => $query->whereNotIn('bookings.state', ['approved', 'refused'])->orWhere('bookings.decided_by_account_id', '!=', $account->id))
            ->where(fn (Builder $query) => $query->where('bookings.state', '!=', 'asked')->orWhere('bookings.asked_by_account_id', '!=', $account->id))
            ->orderByDesc('bookings.updated_at')->limit(self::LIMIT)
            ->get(['bookings.*', 'contracts.project_id', 'projects.label as project', 'machines.name', 'machines.code']);

        return $rows->map(static function (stdClass $row) use ($team, $keeper): array {
            $code = $row->state === 'arrived' ? 'overdue' : (string) $row->state;
            $at = match ($code) {
                'asked' => (string) $row->asked_at,
                'sent' => (string) $row->sent_at,
                'overdue' => CarbonImmutable::parse(substr((string) $row->until_on, 0, 10), EquipmentValues::TIME_ZONE)->addDay()->utc()->toDateTimeString(),
                default => (string) $row->decided_at,
            };

            return [
                'id' => (string) $row->id, 'key' => 'equipment-booking:'.$row->id.':'.$code.':'.substr((string) $row->until_on, 0, 10),
                'kind' => 'equipment-booking', 'code' => 'equipment-booking-'.$code,
                'projectId' => (string) $row->project_id, 'projectLabel' => (string) $row->project,
                'machineLabel' => $row->name === null ? (string) $row->wanted : $row->name.' '.$row->code,
                // The site opens its own Machines page; whoever looks after the list opens the bookings.
                'targetPath' => ! $keeper && in_array($row->contract_id, $team, true)
                    ? '/dashboard/site/machines?projectId='.rawurlencode((string) $row->project_id).'&contractId='.rawurlencode((string) $row->contract_id)
                    : '/dashboard/company/equipment/bookings',
                'readAt' => null, 'occurredAt' => $at,
            ];
        })->all();
    }
}
