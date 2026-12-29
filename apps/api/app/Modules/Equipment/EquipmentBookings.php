<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

/**
 * Bookings of a contractor's machines for its projects (spec 375, owner request 2026-12-23): the site asks, whoever looks
 * after the list approves and sends, the site confirms arrival and return with a photo and the hour meter. The machine's
 * place follows these steps. Private to the company; nothing is written to the project activity log.
 *
 * @phpstan-type Outcome array{status:string,result?:array<string,mixed>}
 */
final readonly class EquipmentBookings
{
    /** A booking in one of these states keeps the machine for its days. */
    public const HOLDING = ['approved', 'sent', 'arrived'];

    private const OUT = ['sent', 'arrived'];

    /** Finished bookings stay on the page this long; the records themselves are kept. */
    private const SHOW_FINISHED_DAYS = 60;

    private const MAX_WORK_LINES = 400;

    public function __construct(
        private EquipmentAccess $access,
        private EquipmentRegister $register,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return Outcome */
    public function overview(User $user): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $managed = $this->access->siteManagerContracts($member['account']);
        $sites = array_values(array_filter(
            $this->register->sites($member['companyId']),
            static fn (array $site): bool => $member['canEdit'] || in_array($site['contractId'], $managed, true),
        ));

        return ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(),
            'canEdit' => $member['canEdit'],
            'seesHours' => $this->access->seesHours($member['account']),
            // Where this person may ask for a machine, or book one directly when they look after the list.
            'sites' => array_map(fn (array $site): array => $site + [
                'work' => in_array($site['contractId'], $managed, true) ? $this->programmeWork($site['contractId']) : [],
            ], $sites),
            'bookings' => $this->bookings($member),
            // Spec 376: planned service days take their place in the calendar.
            'services' => $this->serviceDays($member['companyId']),
        ]];
    }

    /** @return Outcome */
    public function ask(User $user, mixed $input): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $values = EquipmentValues::booking($input, EquipmentValues::today());
        if ($values === null || ! in_array($values['contract_id'], array_column($this->register->sites($member['companyId']), 'contractId'), true)) {
            return ['status' => 'invalid'];
        }
        // Only whoever looks after the list books a machine directly; the site says what it needs.
        if (! $member['canEdit'] && ($values['machine_id'] !== null
            || ! in_array($values['contract_id'], $this->access->siteManagerContracts($member['account']), true))) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($member, $values): array {
            $now = now();
            $columns = ['state' => 'asked'];
            if ($values['machine_id'] !== null) {
                $refusal = $this->cannotTake($member['companyId'], $values['machine_id'], $values['from_on'], $values['until_on'], null);
                if ($refusal !== null) {
                    return ['status' => $refusal];
                }
                $columns = ['state' => 'approved', 'decided_by_account_id' => $member['accountId'], 'decided_at' => $now];
            }
            $id = (string) Str::uuid();
            DB::table('equipment_bookings')->insert($values + $columns + [
                'id' => $id, 'company_id' => $member['companyId'], 'asked_by_account_id' => $member['accountId'], 'asked_at' => $now,
                'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);

            return ['status' => 'saved', 'result' => $this->booking($member, $id)];
        });
    }

    /** @return Outcome */
    public function approve(User $user, string $bookingId, mixed $machineId, int $version): array
    {
        if (! EquipmentValues::isUuid($machineId)) {
            return ['status' => 'invalid'];
        }

        return $this->change($user, $bookingId, $version, 'approve', function (stdClass $booking, array $member) use ($machineId): array|string {
            return $this->cannotTake($member['companyId'], $machineId, (string) $booking->from_on, (string) $booking->until_on, null)
                ?? ['state' => 'approved', 'machine_id' => $machineId, 'decided_by_account_id' => $member['accountId'], 'decided_at' => now()];
        }, $machineId);
    }

    /** @return Outcome */
    public function refuse(User $user, string $bookingId, mixed $reason, int $version): array
    {
        $text = EquipmentValues::reason($reason);

        return $this->change($user, $bookingId, $version, 'refuse', static fn (stdClass $booking, array $member): array|string => $text === null
            ? 'invalid'
            : ['state' => 'refused', 'reason' => $text, 'decided_by_account_id' => $member['accountId'], 'decided_at' => now()]);
    }

    /**
     * A machine already out keeps its first day; only its last day moves.
     *
     * @return Outcome
     */
    public function changeDates(User $user, string $bookingId, mixed $dates, int $version): array
    {
        return $this->change($user, $bookingId, $version, 'changeDates', function (stdClass $booking, array $member) use ($dates): array|string {
            $from = is_array($dates) ? ($dates['fromOn'] ?? null) : null;
            $until = is_array($dates) ? ($dates['untilOn'] ?? null) : null;
            if (! is_array($dates) || count($dates) !== 2 || ! EquipmentValues::areDates($from, $until, EquipmentValues::today())
                || (in_array($booking->state, self::OUT, true) && $from !== substr((string) $booking->from_on, 0, 10))) {
                return 'invalid';
            }
            if ($booking->machine_id !== null && $this->isTaken((string) $booking->machine_id, $from, $until, (string) $booking->id)) {
                return 'machine-busy';
            }
            if ($booking->machine_id !== null && $this->hasService((string) $booking->machine_id, $from, $until)) {
                return 'service-day';
            }

            return ['from_on' => $from, 'until_on' => $until];
        });
    }

    /** @return Outcome */
    public function send(User $user, string $bookingId, int $version): array
    {
        return $this->change($user, $bookingId, $version, 'send', function (stdClass $booking, array $member): array|string {
            // Sent early or late, the machine is taken from today, so the days are checked again.
            $today = EquipmentValues::today();
            $from = min(substr((string) $booking->from_on, 0, 10), $today);
            $until = max(substr((string) $booking->until_on, 0, 10), $today);

            return $this->cannotTake($member['companyId'], (string) $booking->machine_id, $from, $until, (string) $booking->id)
                ?? ['state' => 'sent', 'from_on' => $from, 'sent_by_account_id' => $member['accountId'], 'sent_at' => now()];
        });
    }

    /** @return Outcome */
    public function cancel(User $user, string $bookingId, int $version): array
    {
        return $this->change($user, $bookingId, $version, 'cancel', static fn (stdClass $booking, array $member): array => [
            'state' => 'cancelled', 'decided_by_account_id' => $member['accountId'], 'decided_at' => now(),
        ]);
    }

    /**
     * The site's arrival or return: a photo, the hour meter and a note. The machine moves with it.
     *
     * @param  'arrive'|'return'  $step
     * @return Outcome
     */
    public function move(User $user, string $bookingId, string $step, mixed $hourMeter, mixed $note, UploadedFile $photo, int $version): array
    {
        $values = EquipmentValues::move($hourMeter, $note);
        $mediaType = (string) $photo->getMimeType();
        if ($values === null || ! in_array($mediaType, EquipmentValues::PHOTO_TYPES, true)) {
            return ['status' => 'invalid'];
        }
        $objectVersionId = (string) Str::uuid();
        $stored = null;
        $committed = false;
        try {
            $outcome = $this->change($user, $bookingId, $version, $step, function (stdClass $booking, array $member) use ($step, $values, $mediaType, $photo, $objectVersionId, &$stored): array|string {
                $machine = DB::table('equipment_machines')->where('id', $booking->machine_id)->first();
                if ($machine === null) {
                    return 'inaccessible';
                }
                $arrives = $step === 'arrive';
                $before = $arrives ? null : DB::table('equipment_moves')->where('booking_id', $booking->id)->where('kind', 'arrival')->value('hour_meter');
                if ($before !== null && $values['hour_meter'] !== null && $values['hour_meter'] < (float) $before) {
                    return 'meter-too-low';
                }
                $stored = $this->objects->store($photo, $objectVersionId);
                $now = now();
                DB::table('equipment_moves')->insert($values + [
                    'id' => (string) Str::uuid(), 'booking_id' => $booking->id, 'company_id' => $member['companyId'], 'machine_id' => $booking->machine_id,
                    'kind' => $arrives ? 'arrival' : 'return', 'object_version_id' => $stored->objectVersionId, 'checksum_sha256' => $stored->checksumSha256,
                    'media_type' => $mediaType, 'recorded_by_account_id' => $member['accountId'], 'recorded_at' => $now,
                ]);
                $place = $arrives ? (string) $booking->contract_id : null;
                DB::table('equipment_machines')->where('id', $machine->id)->update([
                    'contract_id' => $place, 'place_note' => $machine->contract_id === $place ? $machine->place_note : null,
                    // A machine marked stopped stays stopped until someone says it works again.
                    'status' => $machine->status === 'stopped' ? 'stopped' : ($arrives ? 'working' : 'free'),
                    'record_version' => (int) $machine->record_version + 1, 'updated_by_account_id' => $member['accountId'], 'updated_at' => $now,
                ]);
                if ($machine->contract_id !== $place) {
                    // The Resident Engineer of the project it left stops seeing its papers.
                    DB::table('equipment_papers')->where('machine_id', $machine->id)->whereNotNull('shared_contract_id')
                        ->update(['shared_contract_id' => null, 'shared_at' => null, 'shared_by_account_id' => null]);
                }

                return ['state' => $arrives ? 'arrived' : 'returned'];
            });
            $committed = $outcome['status'] === 'saved';

            return $outcome;
        } finally {
            if ($stored !== null && ! $committed) {
                try {
                    $this->objects->discardUncommitted($objectVersionId);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        }
    }

    /** @return array{status:string,stream?:resource,mediaType?:string,filename?:string} */
    public function openPhoto(User $user, string $moveId): array
    {
        $member = $this->access->member($user);
        $move = $member === null ? null : DB::table('equipment_moves')->where('id', $moveId)->where('company_id', $member['companyId'])->first();
        if ($move === null) {
            return ['status' => 'inaccessible'];
        }
        $move->filename = 'machine-'.$move->kind;

        return $this->register->open($move);
    }

    /**
     * One step of one booking. The machine is locked first, then the booking, so two people can never give the same days
     * of one machine away at the same moment.
     *
     * @param  callable(stdClass,array<string,mixed>):(array<string,mixed>|string)  $change  the columns to write, or a refusal
     * @return Outcome
     */
    private function change(User $user, string $bookingId, int $version, string $step, callable $change, ?string $machineId = null): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($member, $bookingId, $version, $step, $change, $machineId): array {
            $lock = $machineId ?? DB::table('equipment_bookings')->where('id', $bookingId)->where('company_id', $member['companyId'])->value('machine_id');
            DB::table('equipment_machines')->where('id', $lock)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            $booking = DB::table('equipment_bookings')->where('id', $bookingId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($booking === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $booking->record_version !== $version) {
                return ['status' => 'conflict'];
            }
            if (! $this->can($member, $booking)[$step]) {
                return ['status' => 'denied'];
            }
            $columns = $change($booking, $member);
            if (is_string($columns)) {
                return ['status' => $columns];
            }
            DB::table('equipment_bookings')->where('id', $bookingId)->update($columns + ['record_version' => $version + 1, 'updated_at' => now()]);

            return ['status' => 'saved', 'result' => $this->booking($member, $bookingId)];
        });
    }

    /** Why this machine cannot be given for these days, or null. Call inside a transaction: it locks the machine. */
    private function cannotTake(string $companyId, string $machineId, string $from, string $until, ?string $exceptBookingId): ?string
    {
        $machine = DB::table('equipment_machines')->where('id', $machineId)->where('company_id', $companyId)->lockForUpdate()->first();

        return match (true) {
            $machine === null => 'invalid',
            ! $machine->on_list => 'machine-off-list',
            $machine->status === 'stopped' => 'machine-stopped',
            // Owner decision 23 Dec 2026: no exception.
            $this->register->blockedByPaper($machineId) => 'paper-expired',
            $this->isTaken($machineId, $from, $until, $exceptBookingId) => 'machine-busy',
            $this->hasService($machineId, $from, $until) => 'service-day',
            default => null,
        };
    }

    /**
     * Spec 376: the work a stopped machine was booked for goes to another one. A booking not sent yet changes machine; one
     * already out gets a new booking beside it, because the stopped machine is out until the site returns it. Both
     * machines are already locked by the caller.
     *
     * @param  array<string,mixed>  $member
     * @return string|array{label:string} a refusal, or the other machine and the project
     */
    public function giveTo(array $member, string $stoppedMachineId, string $bookingId, string $machineId): string|array
    {
        $booking = DB::table('equipment_bookings')->where('id', $bookingId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
        if ($booking === null || $booking->machine_id !== $stoppedMachineId || ! isset($this->atRisk($member['companyId'], [$stoppedMachineId], $bookingId)[$stoppedMachineId])) {
            return 'conflict';
        }
        $today = EquipmentValues::today();
        $from = max(substr((string) $booking->from_on, 0, 10), $today);
        $until = max(substr((string) $booking->until_on, 0, 10), $today);
        $refusal = $this->cannotTake($member['companyId'], $machineId, $from, $until, null);
        if ($refusal !== null) {
            return $refusal;
        }
        $now = now();
        $decided = ['machine_id' => $machineId, 'state' => 'approved', 'decided_by_account_id' => $member['accountId'], 'decided_at' => $now, 'updated_at' => $now];
        if ($booking->state === 'approved') {
            DB::table('equipment_bookings')->where('id', $bookingId)->update($decided + ['record_version' => (int) $booking->record_version + 1]);
        } else {
            DB::table('equipment_bookings')->insert($decided + [
                'id' => (string) Str::uuid(), 'company_id' => $member['companyId'], 'contract_id' => $booking->contract_id, 'wanted' => $booking->wanted,
                'purpose' => $booking->purpose, 'from_on' => $from, 'until_on' => $until, 'asked_by_account_id' => $member['accountId'], 'asked_at' => $now,
                'replaces_booking_id' => $bookingId, 'record_version' => 1, 'created_at' => $now,
            ]);
        }
        $machine = DB::table('equipment_machines')->where('id', $machineId)->first(['name', 'code']);
        $project = DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')->where('contracts.id', $booking->contract_id)->value('projects.label');

        return ['label' => mb_substr($machine?->name.' '.$machine?->code.' - '.$project, 0, 300)];
    }

    /**
     * Bookings of these stopped machines that are not over and that no other machine has taken over.
     *
     * @param  array<int,mixed>  $machineIds
     * @return array<string,list<array<string,mixed>>> by machine id
     */
    public function atRisk(string $companyId, array $machineIds, ?string $onlyBookingId = null): array
    {
        $today = EquipmentValues::today();

        return DB::table('equipment_bookings as bookings')->join('contracts', 'contracts.id', '=', 'bookings.contract_id')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('bookings.company_id', $companyId)->whereIn('bookings.machine_id', $machineIds)->whereIn('bookings.state', self::HOLDING)
            ->where(fn (Builder $query) => $query->where('bookings.until_on', '>=', $today)->orWhereIn('bookings.state', self::OUT))
            ->when($onlyBookingId !== null, fn (Builder $query) => $query->where('bookings.id', $onlyBookingId))
            ->whereNotExists(fn (Builder $other) => $other->from('equipment_bookings as others')->whereColumn('others.replaces_booking_id', 'bookings.id')
                ->whereIn('others.state', [...self::HOLDING, 'returned']))
            ->orderBy('bookings.from_on')->get(['bookings.*', 'contracts.project_id', 'projects.label as project'])
            ->groupBy('machine_id')->map(static fn (Collection $rows): array => $rows->map(static fn (stdClass $row): array => [
                'bookingId' => (string) $row->id, 'contractId' => (string) $row->contract_id, 'projectId' => (string) $row->project_id, 'project' => (string) $row->project,
                'wanted' => (string) $row->wanted, 'purpose' => $row->purpose, 'state' => (string) $row->state,
                'fromOn' => substr((string) $row->from_on, 0, 10), 'untilOn' => substr((string) $row->until_on, 0, 10),
            ])->values()->all())->all();
    }

    /** A planned service that is not over on some of these days (spec 376). */
    public function hasService(string $machineId, string $from, string $until, ?string $exceptServiceId = null): bool
    {
        return DB::table('equipment_services')->where('machine_id', $machineId)->where('state', 'planned')->where('until_on', '>=', EquipmentValues::today())
            ->when($exceptServiceId !== null, fn (Builder $query) => $query->where('id', '!=', $exceptServiceId))
            ->where('from_on', '<=', substr($until, 0, 10))->where('until_on', '>=', substr($from, 0, 10))->exists();
    }

    /** @return list<array<string,mixed>> */
    private function serviceDays(string $companyId): array
    {
        return DB::table('equipment_services')->where('company_id', $companyId)->where('state', 'planned')->where('until_on', '>=', EquipmentValues::today())
            ->orderBy('from_on')->get(['id', 'machine_id', 'from_on', 'until_on'])
            ->map(static fn (stdClass $row): array => [
                'id' => (string) $row->id, 'machineId' => (string) $row->machine_id, 'fromOn' => substr((string) $row->from_on, 0, 10), 'untilOn' => substr((string) $row->until_on, 0, 10),
            ])->all();
    }

    public function isTaken(string $machineId, string $from, string $until, ?string $exceptBookingId): bool
    {
        $today = EquipmentValues::today();

        return DB::table('equipment_bookings')->where('machine_id', $machineId)->whereIn('state', self::HOLDING)
            ->when($exceptBookingId !== null, fn (Builder $query) => $query->where('id', '!=', $exceptBookingId))
            ->where('from_on', '<=', substr($until, 0, 10))
            ->where(function (Builder $query) use ($from, $today): void {
                $query->where('until_on', '>=', substr($from, 0, 10));
                // Still out past its last day: the machine is not back, so today is taken too.
                if ($today >= substr($from, 0, 10)) {
                    $query->orWhereIn('state', self::OUT);
                }
            })->exists();
    }

    /**
     * What this person may do with the booking as it stands; the page shows only these buttons.
     *
     * @param  array<string,mixed>  $member
     * @return array{approve:bool,refuse:bool,changeDates:bool,send:bool,cancel:bool,arrive:bool,return:bool}
     */
    private function can(array $member, stdClass $booking): array
    {
        $keeper = (bool) $member['canEdit'];
        $contractId = (string) $booking->contract_id;
        $siteManager = in_array($contractId, $this->access->siteManagerContracts($member['account']), true);
        $siteTeam = in_array($contractId, $this->access->siteTeamContracts($member['account']), true);
        $state = (string) $booking->state;

        return [
            'approve' => $keeper && $state === 'asked',
            'refuse' => $keeper && $state === 'asked',
            'changeDates' => $keeper && in_array($state, ['asked', ...self::HOLDING], true),
            'send' => $keeper && $state === 'approved',
            'cancel' => (in_array($state, ['asked', 'approved'], true) && ($keeper || $siteManager)) || ($state === 'sent' && $keeper),
            'arrive' => $siteTeam && $state === 'sent',
            'return' => ($siteTeam || $keeper) && $state === 'arrived',
        ];
    }

    /**
     * @param  array<string,mixed>  $member
     * @return array<string,mixed>
     */
    private function booking(array $member, string $bookingId): array
    {
        return $this->bookings($member, $bookingId)[0];
    }

    /**
     * @param  array<string,mixed>  $member
     * @return list<array<string,mixed>>
     */
    private function bookings(array $member, ?string $onlyId = null): array
    {
        $rows = DB::table('equipment_bookings as bookings')
            ->join('contracts', 'contracts.id', '=', 'bookings.contract_id')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->leftJoin('equipment_machines as machines', 'machines.id', '=', 'bookings.machine_id')
            ->join('customer_accounts as askers', 'askers.id', '=', 'bookings.asked_by_account_id')
            ->leftJoin('customer_accounts as deciders', 'deciders.id', '=', 'bookings.decided_by_account_id')
            ->where('bookings.company_id', $member['companyId'])
            ->when($onlyId !== null, fn (Builder $query) => $query->where('bookings.id', $onlyId), fn (Builder $query) => $query
                ->where(fn (Builder $open) => $open->whereIn('bookings.state', ['asked', ...self::HOLDING])
                    ->orWhere('bookings.updated_at', '>=', now()->subDays(self::SHOW_FINISHED_DAYS))))
            ->orderBy('bookings.from_on')->orderBy('bookings.asked_at')->orderBy('bookings.id')
            ->get(['bookings.*', 'contracts.project_id', 'projects.label as project', 'machines.name as machine_name', 'machines.code as machine_code',
                'machines.rent_ends_on', 'machines.status as machine_status', 'askers.label as asked_by', 'deciders.label as decided_by']);
        $moves = DB::table('equipment_moves as moves')->join('customer_accounts as people', 'people.id', '=', 'moves.recorded_by_account_id')
            ->whereIn('moves.booking_id', $rows->pluck('id'))->get(['moves.*', 'people.label as recorded_by'])->groupBy('booking_id');
        $papers = DB::table('equipment_papers')->whereIn('machine_id', $rows->whereIn('state', self::HOLDING)->pluck('machine_id')->filter())
            ->where('state', 'current')->where('must_have', true)->orderBy('valid_until')->get(['machine_id', 'paper_type', 'title', 'valid_until'])->groupBy('machine_id');
        $today = EquipmentValues::today();

        return $rows->map(function (stdClass $row) use ($member, $moves, $papers, $today): array {
            /** @var Collection<int,stdClass> $own */
            $own = $moves[$row->id] ?? collect();
            $until = substr((string) $row->until_on, 0, 10);
            $rentEnds = $row->rent_ends_on === null ? null : substr((string) $row->rent_ends_on, 0, 10);
            $holds = in_array($row->state, self::HOLDING, true);
            /** @var stdClass|null $paper */
            $paper = $holds ? ($papers[$row->machine_id] ?? collect())->first(static fn (stdClass $one): bool => substr((string) $one->valid_until, 0, 10) < $until) : null;

            return [
                'id' => (string) $row->id, 'contractId' => (string) $row->contract_id, 'projectId' => (string) $row->project_id, 'project' => (string) $row->project,
                'machineId' => $row->machine_id === null ? null : (string) $row->machine_id, 'machineName' => $row->machine_name, 'machineCode' => $row->machine_code,
                'wanted' => (string) $row->wanted, 'purpose' => $row->purpose, 'fromOn' => substr((string) $row->from_on, 0, 10), 'untilOn' => $until,
                'state' => (string) $row->state, 'reason' => $row->reason, 'askedBy' => (string) $row->asked_by, 'decidedBy' => $row->decided_by,
                'overdue' => $row->state === 'arrived' && $until < $today,
                // Warnings only: a must-have paper or the rent ends before the booking does.
                'paperEnds' => $paper === null ? null : ['type' => (string) $paper->paper_type, 'title' => $paper->title, 'validUntil' => substr((string) $paper->valid_until, 0, 10)],
                'rentEndsOn' => $holds && $rentEnds !== null && $rentEnds < $until ? $rentEnds : null,
                // Spec 376: the machine has a breakdown, so this work is at risk.
                'machineStopped' => $holds && $row->machine_status === 'stopped',
                'arrival' => $this->moveOf($own, 'arrival'), 'return' => $this->moveOf($own, 'return'),
                'can' => $this->can($member, $row), 'recordVersion' => (int) $row->record_version,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int,stdClass>  $moves
     * @return array<string,mixed>|null
     */
    private function moveOf(Collection $moves, string $kind): ?array
    {
        $move = $moves->firstWhere('kind', $kind);

        return $move === null ? null : [
            'id' => (string) $move->id, 'on' => EquipmentValues::today(CarbonImmutable::parse((string) $move->recorded_at)), 'by' => (string) $move->recorded_by,
            'hourMeter' => $move->hour_meter === null ? null : (float) $move->hour_meter, 'note' => $move->note,
        ];
    }

    /** @return list<string> the work in the contract's approved programme (code and trade), to point a booking at */
    private function programmeWork(string $contractId): array
    {
        $activities = json_decode((string) DB::table('contract_programme_revisions')->where('contract_id', $contractId)->where('status', 'Approved')
            ->orderByDesc('business_version')->value('activities'), true);
        $work = [];
        foreach (is_array($activities) ? $activities : [] as $one) {
            if (is_array($one) && is_string($one['activity_id'] ?? null) && is_string($one['discipline'] ?? null)) {
                $work[] = mb_substr($one['activity_id'].' - '.$one['discipline'], 0, 200);
            }
        }

        return array_slice(array_values(array_unique($work)), 0, self::MAX_WORK_LINES);
    }
}
