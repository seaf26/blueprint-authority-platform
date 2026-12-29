<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;
use Throwable;

/**
 * A contractor's own machines and their papers (spec 367, owner decisions 2026-12-23). Private to the company: another
 * company's ids answer "not found". Nothing here is written to the project activity log, which the owner company reads.
 */
final readonly class EquipmentRegister
{
    private const MAX_PAPERS_PER_MACHINE = 40;

    public function __construct(private EquipmentAccess $access, private PrivateEvidenceObjectStore $objects, private EquipmentStops $stops) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => [
            'today' => EquipmentValues::today(),
            'canEdit' => $member['canEdit'],
            'managers' => $member['managers'],
            'canGiveRole' => $member['isAdministrator'],
            'seesHours' => $this->access->seesHours($member['account']),
            'sites' => $this->sites($member['companyId']),
            'machines' => $this->machines($member['companyId']),
        ]];
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function saveMachine(User $user, ?string $machineId, mixed $input, int $expectedVersion): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $values = EquipmentValues::machine($input);
        if ($values === null) {
            return ['status' => 'invalid'];
        }

        try {
            return DB::transaction(function () use ($member, $machineId, $values, $expectedVersion): array {
                $companyId = $member['companyId'];
                $current = $machineId === null ? null
                    : DB::table('equipment_machines')->where('id', $machineId)->where('company_id', $companyId)->lockForUpdate()->first();
                if ($machineId !== null && $current === null) {
                    return ['status' => 'inaccessible'];
                }
                if (($current === null ? 0 : (int) $current->record_version) !== $expectedVersion) {
                    return ['status' => 'conflict'];
                }
                $moves = $values['contract_id'] !== ($current->contract_id ?? null);
                // Spec 375: once a machine has been sent through a booking, its place follows arrivals and returns.
                if ($current !== null && $moves && $this->hasBooking((string) $current->id, ['sent', 'arrived', 'returned'])) {
                    return ['status' => 'place-follows'];
                }
                if ($current !== null && (bool) $current->on_list && ! $values['on_list'] && $this->hasBooking((string) $current->id, EquipmentBookings::HOLDING)) {
                    return ['status' => 'machine-booked'];
                }
                if ($moves && $values['contract_id'] !== null) {
                    if (! in_array($values['contract_id'], array_column($this->sites($companyId), 'contractId'), true)) {
                        return ['status' => 'invalid'];
                    }
                    // Spec 376: a stopped machine is not sent anywhere until it is fixed.
                    if ($current !== null && $current->status === 'stopped' && $values['status'] === 'stopped') {
                        return ['status' => 'machine-stopped'];
                    }
                    // Owner decision 23 Dec 2026: an expired "must have" paper stops a machine from being sent, with no exception.
                    if ($current !== null && $this->blockedByPaper((string) $current->id)) {
                        return ['status' => 'paper-expired'];
                    }
                }
                $now = now();
                $values += ['updated_by_account_id' => $member['accountId'], 'updated_at' => $now];
                if ($current === null) {
                    $machineId = (string) Str::uuid();
                    DB::table('equipment_machines')->insert($values + [
                        'id' => $machineId, 'company_id' => $companyId, 'record_version' => 1,
                        'created_by_account_id' => $member['accountId'], 'created_at' => $now,
                    ]);
                } else {
                    DB::table('equipment_machines')->where('id', $machineId)->update($values + ['record_version' => $expectedVersion + 1]);
                    // The Resident Engineer of the project it left stops seeing its papers.
                    if ($moves || ! $values['on_list']) {
                        DB::table('equipment_papers')->where('machine_id', $machineId)->whereNotNull('shared_contract_id')
                            ->update(['shared_contract_id' => null, 'shared_at' => null, 'shared_by_account_id' => null]);
                    }
                }
                $this->followStatus((string) $machineId, $member['accountId']);

                return ['status' => 'saved', 'result' => $this->machine($companyId, (string) $machineId)];
            });
        } catch (UniqueConstraintViolationException) {
            return ['status' => 'duplicate'];
        }
    }

    /** Spec 376: "stopped" set by hand opens a breakdown; set back, or taken off the list, it ends it. */
    private function followStatus(string $machineId, string $accountId): void
    {
        $machine = DB::table('equipment_machines')->where('id', $machineId)->first();
        $open = $this->stops->openOf($machineId);
        if ($machine === null) {
            return;
        }
        if ($machine->status === 'stopped' && $machine->on_list && $open === null) {
            $this->stops->open($machine, $accountId, 'by-hand');
        } elseif ($open !== null && ! $machine->on_list) {
            $this->stops->close($open, 'off-list', $accountId);
        } elseif ($open !== null && $machine->status !== 'stopped') {
            $this->stops->close($open, 'fixed', $accountId);
        }
    }

    /**
     * Adds a paper, or a renewed copy of one ($replacesPaperId). The renewed copy keeps the series; the old file stays as
     * history, and the Resident Engineer keeps seeing the old one until the contractor shares the new one.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function addPaper(User $user, string $machineId, mixed $input, ?string $replacesPaperId, UploadedFile $file): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }
        $values = EquipmentValues::paper($input);
        $mediaType = (string) $file->getMimeType();
        if ($values === null || ! in_array($mediaType, EquipmentValues::MEDIA_TYPES, true)) {
            return ['status' => 'invalid'];
        }
        if (! DB::table('equipment_machines')->where('id', $machineId)->where('company_id', $member['companyId'])->exists()) {
            return ['status' => 'inaccessible'];
        }

        $objectVersionId = (string) Str::uuid();
        $committed = false;
        try {
            $stored = $this->objects->store($file, $objectVersionId);
            $filename = Str::limit(basename(str_replace('\\', '/', $file->getClientOriginalName())), 190, '');
            $outcome = DB::transaction(function () use ($member, $machineId, $values, $replacesPaperId, $stored, $mediaType, $filename): array {
                $machine = DB::table('equipment_machines')->where('id', $machineId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
                if ($machine === null) {
                    return ['status' => 'inaccessible'];
                }
                $now = now();
                $id = (string) Str::uuid();
                $seriesId = $id;
                $version = 1;
                if ($replacesPaperId !== null) {
                    $old = $this->currentPaper($member['companyId'], $replacesPaperId);
                    if ($old === null || (string) $old->machine_id !== $machineId) {
                        return ['status' => 'conflict'];
                    }
                    $seriesId = (string) $old->series_id;
                    $version = (int) $old->version_number + 1;
                    DB::table('equipment_papers')->where('id', $old->id)->update([
                        'state' => 'replaced', 'record_version' => (int) $old->record_version + 1,
                        'updated_by_account_id' => $member['accountId'], 'updated_at' => $now,
                    ]);
                } elseif (DB::table('equipment_papers')->where('machine_id', $machineId)->where('state', 'current')->count() >= self::MAX_PAPERS_PER_MACHINE) {
                    return ['status' => 'limit'];
                }
                DB::table('equipment_papers')->insert($values + [
                    'id' => $id, 'series_id' => $seriesId, 'version_number' => $version, 'company_id' => $member['companyId'],
                    'machine_id' => $machineId, 'state' => 'current', 'object_version_id' => $stored->objectVersionId,
                    'checksum_sha256' => $stored->checksumSha256, 'media_type' => $mediaType, 'filename' => $filename === '' ? 'paper' : $filename,
                    'record_version' => 1, 'created_by_account_id' => $member['accountId'], 'updated_by_account_id' => $member['accountId'],
                    'created_at' => $now, 'updated_at' => $now,
                ]);

                return ['status' => 'saved', 'result' => $this->machine($member['companyId'], $machineId)];
            });
            $committed = $outcome['status'] === 'saved';

            return $outcome;
        } finally {
            if (! $committed) {
                try {
                    $this->objects->discardUncommitted($objectVersionId);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        }
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function changePaper(User $user, string $paperId, mixed $input, int $expectedVersion): array
    {
        $values = EquipmentValues::paper($input);

        return $this->onPaper($user, $paperId, $expectedVersion, function (stdClass $paper) use ($values): array|string {
            if ($values === null) {
                return 'invalid';
            }
            // A paper changed into a type that may not be shared stops being shared, old copies included.
            if (! in_array($values['paper_type'], EquipmentValues::SHAREABLE_TYPES, true)) {
                $this->stopSharing((string) $paper->series_id);
            }

            return $values;
        });
    }

    /** @return array{status:string,result?:array<string,mixed>} */
    public function removePaper(User $user, string $paperId, int $expectedVersion): array
    {
        return $this->onPaper($user, $paperId, $expectedVersion, function (stdClass $paper): array {
            $this->stopSharing((string) $paper->series_id);

            return ['state' => 'removed'];
        });
    }

    /**
     * Shows this paper to the Resident Engineer of the contract the machine is on, or takes it back.
     *
     * @return array{status:string,result?:array<string,mixed>}
     */
    public function sharePaper(User $user, string $paperId, bool $shared, int $expectedVersion): array
    {
        return $this->onPaper($user, $paperId, $expectedVersion, function (stdClass $paper, string $accountId) use ($shared): array|string {
            $machine = DB::table('equipment_machines')->where('id', $paper->machine_id)->first(['contract_id', 'on_list']);
            if ($shared && ($machine === null || $machine->contract_id === null || ! $machine->on_list
                || ! in_array($paper->paper_type, EquipmentValues::SHAREABLE_TYPES, true))) {
                return 'invalid';
            }
            $this->stopSharing((string) $paper->series_id);

            return $shared
                ? ['shared_contract_id' => $machine->contract_id, 'shared_at' => now(), 'shared_by_account_id' => $accountId]
                : [];
        });
    }

    /** @return array{status:string,stream?:resource,mediaType?:string,filename?:string} */
    public function openPaper(User $user, string $paperId): array
    {
        $member = $this->access->member($user);
        $paper = $member === null ? null
            : DB::table('equipment_papers')->where('id', $paperId)->where('company_id', $member['companyId'])->where('state', '!=', 'removed')->first();

        return $paper === null ? ['status' => 'inaccessible'] : $this->open($paper);
    }

    /** @return array{status:string,stream?:resource,mediaType?:string,filename?:string} */
    public function open(stdClass $paper): array
    {
        $stream = $this->objects->open((string) $paper->object_version_id, (string) $paper->checksum_sha256);

        return is_resource($stream)
            ? ['status' => 'ready', 'stream' => $stream, 'mediaType' => (string) $paper->media_type, 'filename' => (string) $paper->filename]
            : ['status' => 'unavailable'];
    }

    /**
     * @param  callable(stdClass,string):(array<string,mixed>|string)  $change  the columns to write, or a refusal
     * @return array{status:string,result?:array<string,mixed>}
     */
    private function onPaper(User $user, string $paperId, int $expectedVersion, callable $change): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canEdit']) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($member, $paperId, $expectedVersion, $change): array {
            $machineId = DB::table('equipment_papers')->where('id', $paperId)->where('company_id', $member['companyId'])->value('machine_id');
            // The machine first, then the paper: the same order as adding a paper or moving the machine.
            DB::table('equipment_machines')->where('id', $machineId)->lockForUpdate()->first();
            $paper = $this->currentPaper($member['companyId'], $paperId);
            if ($paper === null) {
                return ['status' => 'inaccessible'];
            }
            if ((int) $paper->record_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $columns = $change($paper, $member['accountId']);
            if (is_string($columns)) {
                return ['status' => $columns];
            }
            DB::table('equipment_papers')->where('id', $paperId)->update($columns + [
                'record_version' => $expectedVersion + 1, 'updated_by_account_id' => $member['accountId'], 'updated_at' => now(),
            ]);

            return ['status' => 'saved', 'result' => $this->machine($member['companyId'], (string) $machineId)];
        });
    }

    private function currentPaper(string $companyId, string $paperId): ?stdClass
    {
        return DB::table('equipment_papers')->where('id', $paperId)->where('company_id', $companyId)
            ->where('state', 'current')->lockForUpdate()->first();
    }

    private function stopSharing(string $seriesId): void
    {
        DB::table('equipment_papers')->where('series_id', $seriesId)->whereNotNull('shared_contract_id')
            ->update(['shared_contract_id' => null, 'shared_at' => null, 'shared_by_account_id' => null]);
    }

    /** @param  list<string>  $states */
    private function hasBooking(string $machineId, array $states): bool
    {
        return DB::table('equipment_bookings')->where('machine_id', $machineId)->whereIn('state', $states)->exists();
    }

    public function blockedByPaper(string $machineId): bool
    {
        return DB::table('equipment_papers')->where('machine_id', $machineId)->where('state', 'current')->where('must_have', true)
            ->where('valid_until', '<', EquipmentValues::today())->exists();
    }

    /** @return list<array{contractId:string,projectId:string,project:string}> the company's own running contracts */
    public function sites(string $companyId): array
    {
        return DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('contracts.awarded_company_id', $companyId)->where('contracts.state', 'Active')
            ->orderBy('projects.label')->get(['contracts.id', 'contracts.project_id', 'projects.label'])
            ->map(static fn (stdClass $row): array => [
                'contractId' => (string) $row->id, 'projectId' => (string) $row->project_id, 'project' => (string) $row->label,
            ])->values()->all();
    }

    /** @return array<string,mixed> */
    private function machine(string $companyId, string $machineId): array
    {
        return $this->machines($companyId, $machineId)[0];
    }

    /** @return list<array<string,mixed>> */
    private function machines(string $companyId, ?string $onlyId = null): array
    {
        $rows = DB::table('equipment_machines as machines')
            ->leftJoin('contracts', 'contracts.id', '=', 'machines.contract_id')
            ->leftJoin('projects', 'projects.id', '=', 'contracts.project_id')
            ->where('machines.company_id', $companyId)
            ->when($onlyId !== null, fn ($query) => $query->where('machines.id', $onlyId))
            ->orderBy('machines.name')->orderBy('machines.code')->get(['machines.*', 'projects.label as project']);
        $papers = DB::table('equipment_papers')->where('company_id', $companyId)->where('state', '!=', 'removed')
            ->when($onlyId !== null, fn ($query) => $query->where('machine_id', $onlyId))
            ->orderBy('valid_until')->orderBy('created_at')->get()->groupBy('machine_id');
        $today = EquipmentValues::today();
        // Soonest first, so the first one of a machine is where it is now or where it goes next.
        $bookings = DB::table('equipment_bookings as bookings')->join('contracts', 'contracts.id', '=', 'bookings.contract_id')
            ->join('projects', 'projects.id', '=', 'contracts.project_id')->where('bookings.company_id', $companyId)
            ->whereIn('bookings.state', [...EquipmentBookings::HOLDING, 'returned'])->whereNotNull('bookings.machine_id')
            ->when($onlyId !== null, fn ($query) => $query->where('bookings.machine_id', $onlyId))
            ->orderBy('bookings.from_on')->get(['bookings.machine_id', 'bookings.state', 'bookings.from_on', 'bookings.until_on', 'projects.label as project'])
            ->groupBy('machine_id');

        return $rows->map(function (stdClass $row) use ($papers, $bookings, $today): array {
            $own = $bookings[$row->id] ?? collect();
            $next = $own->firstWhere('state', 'arrived') ?? $own->firstWhere('state', 'sent') ?? $own->firstWhere('state', 'approved');
            /** @var Collection<int,stdClass> $all */
            $all = $papers[$row->id] ?? collect();
            $oldCopies = $all->where('state', 'replaced')->groupBy('series_id');
            $current = $all->where('state', 'current')->map(fn (stdClass $paper): array => $this->paper($paper, $oldCopies[$paper->series_id] ?? collect(), $today))->values()->all();

            return [
                'id' => (string) $row->id, 'code' => (string) $row->code, 'name' => (string) $row->name,
                'ownership' => (string) $row->ownership, 'rentedFrom' => $row->rented_from,
                'rentEndsOn' => $row->rent_ends_on === null ? null : substr((string) $row->rent_ends_on, 0, 10),
                'contractId' => $row->contract_id === null ? null : (string) $row->contract_id, 'project' => $row->project,
                'placeNote' => $row->place_note, 'status' => (string) $row->status, 'onList' => (bool) $row->on_list,
                'recordVersion' => (int) $row->record_version,
                'placeByHand' => $own->every(static fn (stdClass $booking): bool => $booking->state === 'approved'),
                'booking' => $next === null ? null : [
                    'state' => (string) $next->state, 'project' => (string) $next->project,
                    'fromOn' => substr((string) $next->from_on, 0, 10), 'untilOn' => substr((string) $next->until_on, 0, 10),
                ],
                // Booking and sending (part 3) read this: an expired "must have" paper stops both.
                'blocked' => array_filter($current, static fn (array $paper): bool => $paper['mustHave'] && $paper['daysLeft'] < 0) !== [],
                'papers' => $current,
            ];
        })->values()->all();
    }

    /**
     * @param  Collection<int,stdClass>  $oldCopies
     * @return array<string,mixed>
     */
    private function paper(stdClass $row, Collection $oldCopies, string $today): array
    {
        return [
            'id' => (string) $row->id, 'type' => (string) $row->paper_type, 'title' => $row->title, 'holderName' => $row->holder_name,
            'validUntil' => substr((string) $row->valid_until, 0, 10), 'daysLeft' => EquipmentValues::daysLeft((string) $row->valid_until, $today),
            'mustHave' => (bool) $row->must_have, 'mediaType' => (string) $row->media_type, 'filename' => (string) $row->filename,
            'canShare' => in_array($row->paper_type, EquipmentValues::SHAREABLE_TYPES, true),
            // 'old': renewed after sharing, so the Resident Engineer still sees the copy before this one.
            'shared' => $row->shared_contract_id !== null ? 'yes' : ($oldCopies->whereNotNull('shared_contract_id')->isNotEmpty() ? 'old' : 'no'),
            'recordVersion' => (int) $row->record_version,
            'oldCopies' => $oldCopies->sortByDesc('version_number')->map(static fn (stdClass $old): array => [
                'id' => (string) $old->id, 'validUntil' => substr((string) $old->valid_until, 0, 10),
            ])->values()->all(),
        ];
    }
}
