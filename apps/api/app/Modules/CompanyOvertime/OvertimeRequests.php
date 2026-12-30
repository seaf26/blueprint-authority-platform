<?php

namespace App\Modules\CompanyOvertime;

use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyLeave\ApprovedLeave;
use App\Modules\CompanyLeave\LeaveDays;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Overtime from asking to the answer about extra hours (spec 378). The person asks and their manager agrees, or the
 * manager arranges it for their people. Nobody answers for themselves, and nothing is paid here.
 */
final readonly class OvertimeRequests
{
    /** Work nobody agreed is asked for afterwards, as far back as a roll call reaches. */
    private const DAYS_BACK = 31;

    private const DAYS_AHEAD = 60;

    private const LIMIT = 300;

    public function __construct(
        private OvertimeAccess $access, private OvertimeRules $rules, private OvertimeHours $hours, private OvertimeMonths $months, private OvertimeHistory $history,
        private CompanyPeopleAccess $people, private LeaveDays $names, private ApprovedLeave $leave,
    ) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today();
        $person = $viewer['personId'] === null ? null : $this->names->person($viewer['companyId'], $viewer['personId']);
        $work = $this->work($viewer);
        $list = fn (array $rows): array => array_map(fn (object $row): array => $this->present($row), array_slice(array_values($rows), 0, self::LIMIT));

        return ['status' => 'ok', 'data' => [
            'today' => $today->toDateString(), 'firstDay' => $today->subDays(self::DAYS_BACK)->toDateString(), 'lastDay' => $today->addDays(self::DAYS_AHEAD)->toDateString(),
            'thisMonth' => $today->format('Y-m'), 'hasRules' => $this->rules->confirmed($viewer['companyId']) !== [], 'rulesWait' => $this->rules->toDecide($viewer) !== null, 'readsAll' => $viewer['isHr'] || $viewer['isDirector'],
            'me' => $person === null ? null : [
                'personId' => (string) $person->id, 'managers' => $this->names->labels($this->access->managers($person)),
                'requests' => $list($this->hours->read($viewer['companyId'], $this->hours->rows($viewer['companyId'])->where('request.person_id', $person->id)->orderByDesc('request.day')->orderByDesc('request.created_at')->limit(50))),
            ],
            'team' => array_map(LeaveDays::name(...), $this->access->team($viewer)),
            'toAgree' => $list($work['toAgree']), 'toAnswer' => $list($work['toAnswer']), 'toComplete' => $list($work['toComplete']), 'coming' => $list($work['coming']),
            'toCheck' => $this->months->toCheck($viewer),
        ]];
    }

    /**
     * What waits for this reader: requests and extra hours to answer, days whose attendance has no times yet, and what is
     * coming up. HR reads the last two for the whole company.
     *
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}  $viewer
     * @return array{toAgree:list<object>,toAnswer:list<object>,toComplete:list<object>,coming:list<object>}
     */
    public function work(array $viewer): array
    {
        $today = $this->people->today();
        $rows = $this->hours->read($viewer['companyId'], $this->hours->rows($viewer['companyId'])->whereIn('request.state', OvertimeHours::ACTIVE)
            ->where('request.day', '>=', $today->subMonths(6)->toDateString())->orderBy('request.day')->orderBy('request.id')->limit(5000));
        $people = [];
        foreach ($rows as $row) {
            $people[(string) $row->person_id] ??= OvertimeHours::personOf($row);
        }
        $managers = $this->access->managersOf($viewer['companyId'], $people);
        $work = ['toAgree' => [], 'toAnswer' => [], 'toComplete' => [], 'coming' => []];
        foreach ($rows as $row) {
            $manages = in_array($viewer['accountId'], $managers[(string) $row->person_id], true);
            $follows = $manages || ($viewer['isHr'] && $row->person_id !== $viewer['personId']);
            $list = match (true) {
                $row->state === 'waiting' => $manages ? 'toAgree' : null,
                $row->hours['extraState'] === 'waiting' => $manages ? 'toAnswer' : null,
                in_array($row->hours['status'], ['no-mark', 'no-leaving-time'], true) => $follows ? 'toComplete' : null,
                $row->hours['status'] === 'planned' => $follows ? 'coming' : null,
                default => null,
            };
            if ($list !== null) {
                $work[$list][] = $row;
            }
        }

        return $work;
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $requestId): array
    {
        $viewer = $this->access->viewer($user);
        $row = $viewer === null ? null : $this->row($viewer['companyId'], $requestId);
        if ($row === null || ! $this->mayRead($viewer, $row)) {
            return ['status' => 'inaccessible'];
        }
        $person = OvertimeHours::personOf($row);
        $isMe = $viewer['personId'] === $row->person_id;
        $managers = $this->access->managers($person);
        $manages = in_array($viewer['accountId'], $managers, true);
        $isAhead = $this->isAhead($row);
        $extraWaits = $row->state === 'agreed' && $row->hours['extraState'] === 'waiting';
        $isOpen = ! $this->months->isChecked($row->person_id, substr((string) $row->day, 0, 7));
        $rules = $this->rules->inForce($viewer['companyId'], substr((string) $row->day, 0, 7));

        return ['status' => 'ok', 'data' => [
            ...$this->present($row), 'isMe' => $isMe, 'isAhead' => $isAhead, 'monthChecked' => ! $isOpen,
            // The roll call of the day for the manager, the month for HR and the person.
            'place' => $manages ? ($row->person_project ?? 'office') : null, 'readsAttendance' => $isMe || $viewer['isHr'],
            'waitsFor' => $row->state === 'waiting' || $extraWaits ? $this->names->labels($managers) : [],
            'mayAgree' => $row->state === 'waiting' && $manages, 'mayAnswerExtra' => $extraWaits && $manages,
            'mayWithdraw' => $isMe && $this->isWithdrawable($row), 'mayCallOff' => $row->state === 'agreed' && $manages && $isAhead,
            'maySendBack' => $row->state === 'agreed' && $isOpen && $this->access->mayCheckMonth($viewer, $person),
            'used' => $this->hours->used($viewer['companyId'], (string) $row->person_id, (string) $row->day, $requestId),
            'most' => ['day' => $rules?->most_day, 'month' => $rules?->most_month, 'year' => $rules?->most_year],
            'history' => $this->history->ofRequest($requestId),
        ]];
    }

    /**
     * The person asks, or the manager arranges it for one or more of their people. For several people, those it cannot be
     * written for are named and the others are written.
     *
     * @return array<string,mixed>
     */
    public function ask(User $user, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        if (! PeopleValues::hasExactly($value, ['day', 'from', 'kind', 'limitSeen', 'personIds', 'reason', 'to']) || ! $this->isDay($value['day']) || ! in_array($value['kind'], OvertimeValues::KINDS, true)
            || ! OvertimeValues::isSpan($value['from'], $value['to']) || ! is_bool($value['limitSeen']) || ! is_array($value['personIds']) || ! array_is_list($value['personIds'])
            || $value['personIds'] === [] || count($value['personIds']) > 200 || array_filter($value['personIds'], static fn (mixed $id): bool => ! is_string($id)) !== []
            || count(array_unique($value['personIds'])) !== count($value['personIds'])) {
            return ['status' => 'invalid'];
        }
        $ids = $value['personIds'];
        $isMe = $ids === [$viewer['personId']];
        $reason = PeopleValues::note($value['reason'], 500);
        if ($reason === null) {
            return ['status' => 'invalid'];
        }
        $people = DB::table('company_people')->where('company_id', $viewer['companyId'])->whereIn('id', $ids)->orderBy('id')->get()->all();
        $managers = $this->access->managersOf($viewer['companyId'], $people);
        if (! $isMe && in_array($viewer['personId'], $ids, true)) {
            return ['status' => 'own'];
        }
        if (count($people) !== count($ids) || (! $isMe && array_filter($managers, static fn (array $accounts): bool => ! in_array($viewer['accountId'], $accounts, true)) !== [])) {
            return ['status' => 'inaccessible'];
        }
        $rules = $this->rules->inForce($viewer['companyId'], substr($value['day'], 0, 7));
        if ($rules === null) {
            return ['status' => 'no-rules'];
        }
        if ($isMe && $managers[$ids[0]] === []) {
            return ['status' => 'no-manager'];
        }

        $written = [];
        $skipped = [];
        foreach ($people as $person) {
            $id = (string) Str::uuid();
            $status = DB::transaction(fn (): string => $this->write($viewer, $person, $rules, $value, $reason, $isMe, $id), 3);
            if ($status === 'saved') {
                $written[] = $id;
            } elseif (count($people) === 1) {
                return ['status' => $status];
            } else {
                $skipped[] = [...LeaveDays::name($person), 'why' => $status];
            }
        }

        return ['status' => 'ok', 'data' => ['written' => $written, 'skipped' => $skipped]];
    }

    /** @return array<string,mixed> */
    public function agree(User $user, string $requestId, mixed $from, mixed $to, mixed $limitSeen, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($from, $to, $limitSeen): string|array {
            if (! $this->manages($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }
            if ($row->state !== 'waiting') {
                return 'conflict';
            }
            if (! is_bool($limitSeen) || ! OvertimeValues::isSpan($from, $to)) {
                return 'invalid';
            }
            $rules = $this->rules->inForce($viewer['companyId'], substr((string) $row->day, 0, 7));
            $isAhead = OvertimeValues::starts((string) $row->day, $from)->isFuture();
            $problem = $this->problem($viewer['companyId'], $person, (string) $row->day, $row->kind, $from, $to, (string) $row->id);
            $passes = OvertimeHours::passes($this->hours->used($viewer['companyId'], (string) $row->person_id, (string) $row->day, (string) $row->id), OvertimeValues::length($from, $to), $rules);
            if ($problem !== null || ($passes && ($isAhead || ! $limitSeen))) {
                return $problem ?? ($isAhead ? 'over-limit' : 'limit-unseen');
            }
            // Sent back by HR after it had been agreed in time: it stays so, unless there are more hours than before.
            $stays = (bool) $row->agreed_before && OvertimeValues::overlap(OvertimeValues::span($from, $to), OvertimeValues::span($row->from_time, $row->to_time)) === OvertimeValues::length($from, $to);

            return ['agreed', [
                'state' => 'agreed', 'from_time' => $from, 'to_time' => $to, 'agreed_by_account_id' => $viewer['accountId'], 'agreed_at' => now(),
                'agreed_before' => $isAhead || $stays, 'over_limit' => $passes, 'answer_encrypted' => null,
            ], ['from' => $from, 'to' => $to], null];
        });
    }

    /** @return array<string,mixed> */
    public function refuse(User $user, string $requestId, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, fn (array $viewer, object $row, object $person): string|array => match (true) {
            ! $this->manages($viewer, $person) => $this->refusal($viewer, $row),
            $row->state !== 'waiting' => 'conflict',
            default => $this->closing($viewer, 'refused', $reason),
        });
    }

    /** @return array<string,mixed> */
    public function withdraw(User $user, string $requestId, int $version): array
    {
        return $this->change($user, $requestId, $version, fn (array $viewer, object $row): string|array => match (true) {
            $viewer['personId'] !== $row->person_id => 'denied',
            ! $this->isWithdrawable($row) => 'conflict',
            default => ['withdrawn', ['state' => 'withdrawn', 'closed_by_account_id' => $viewer['accountId'], 'closed_at' => now()], null, null],
        });
    }

    /**
     * The manager calls agreed work off before it starts. Work that began is compared with attendance instead.
     *
     * @return array<string,mixed>
     */
    public function callOff(User $user, string $requestId, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, fn (array $viewer, object $row, object $person): string|array => match (true) {
            ! $this->manages($viewer, $person) => $this->refusal($viewer, $row),
            $row->state !== 'agreed' || ! $this->isAhead($row) => 'conflict',
            default => $this->closing($viewer, 'called-off', $reason),
        });
    }

    /**
     * Extra hours: accepted, or refused with a reason. `minutes` is what the manager saw, so a corrected attendance time
     * in between is not answered unseen.
     *
     * @return array<string,mixed>
     */
    public function answerExtra(User $user, string $requestId, mixed $accept, mixed $minutes, mixed $reason, mixed $limitSeen, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($accept, $minutes, $reason, $limitSeen): string|array {
            if (! $this->manages($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }
            if (! is_bool($accept) || ! is_bool($limitSeen) || ! is_int($minutes)) {
                return 'invalid';
            }
            if ($row->state !== 'agreed' || $row->hours['extraState'] !== 'waiting' || $row->hours['extra'] !== $minutes) {
                return 'conflict';
            }
            $why = $reason === null ? null : PeopleValues::note($reason, 500);
            if ($why === null && ($reason !== null || ! $accept)) {
                return 'invalid';
            }
            $passes = $accept && OvertimeHours::passes(
                $this->hours->used($viewer['companyId'], (string) $row->person_id, (string) $row->day, (string) $row->id), $row->hours['counted'] + $minutes,
                $this->rules->inForce($viewer['companyId'], substr((string) $row->day, 0, 7)),
            );
            if ($passes && ! $limitSeen) {
                return 'limit-unseen';
            }

            return [$accept ? 'extra-accepted' : 'extra-refused', [
                'extra_answer' => $accept ? 'accepted' : 'refused', 'extra_minutes' => $minutes, 'extra_by_account_id' => $viewer['accountId'], 'extra_at' => now(),
                'over_limit' => (bool) $row->over_limit || $passes, 'answer_encrypted' => $why === null ? null : Crypt::encryptString($why),
            ], ['minutes' => $minutes], $why];
        });
    }

    /**
     * HR found something wrong: the manager answers again.
     *
     * @return array<string,mixed>
     */
    public function sendBack(User $user, string $requestId, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($reason): string|array {
            if (! $this->access->mayCheckMonth($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }
            $why = PeopleValues::note($reason, 500);

            return match (true) {
                $row->state !== 'agreed' => 'conflict',
                $why === null => 'invalid',
                default => ['sent-back', [
                    'state' => 'waiting', 'agreed_by_account_id' => null, 'agreed_at' => null, 'over_limit' => false, 'answer_encrypted' => Crypt::encryptString($why),
                    'extra_answer' => null, 'extra_minutes' => null, 'extra_by_account_id' => null, 'extra_at' => null,
                ], null, $why],
            };
        });
    }

    /** @return array<string,mixed> */
    public function present(object $row): array
    {
        return [
            'id' => (string) $row->id, 'state' => $row->state, 'person' => LeaveDays::name(OvertimeHours::personOf($row)), 'day' => (string) $row->day, 'kind' => $row->kind,
            'from' => $row->from_time, 'to' => $row->to_time, 'askedFrom' => $row->asked_from, 'askedTo' => $row->asked_to, 'reason' => Crypt::decryptString($row->reason_encrypted),
            'askedAt' => $row->created_at, 'enteredBy' => $row->entered_by_account_id === $row->person_account ? null : $row->entered_by,
            'agreedBy' => $row->agreed_by, 'agreedAt' => $row->agreed_at, 'agreedBefore' => $row->agreed_at === null ? null : (bool) $row->agreed_before, 'overLimit' => (bool) $row->over_limit,
            'closedBy' => $row->closed_by, 'closedAt' => $row->closed_at, 'extraBy' => $row->hours['extraState'] === 'waiting' ? null : $row->extra_by, 'extraAt' => $row->extra_at,
            'answer' => $row->answer_encrypted === null ? null : Crypt::decryptString($row->answer_encrypted),
            'attendance' => $row->mark_status === null ? null : ['status' => $row->mark_status, 'cameAt' => $row->came_at, 'leftAt' => $row->left_at],
            'hours' => $row->hours, 'recordVersion' => (int) $row->record_version,
        ];
    }

    /**
     * Writes one person's overtime under their lock. Call inside a transaction.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @param  array<string,mixed>  $value
     */
    private function write(array $viewer, object $person, object $rules, array $value, string $reason, bool $isMe, string $id): string
    {
        $this->names->lock((string) $person->id);
        ['day' => $day, 'kind' => $kind, 'from' => $from, 'to' => $to] = $value;
        $problem = $this->problem($viewer['companyId'], $person, $day, $kind, $from, $to, null);
        if ($problem !== null) {
            return $problem;
        }
        $isAhead = OvertimeValues::starts($day, $from)->isFuture();
        $passes = OvertimeHours::passes($this->hours->used($viewer['companyId'], (string) $person->id, $day, null), OvertimeValues::length($from, $to), $rules);
        // Time that was already worked is not hidden behind a limit: the manager sees the warning and decides.
        if ($passes && ($isAhead || (! $isMe && ! $value['limitSeen']))) {
            return $isAhead ? 'over-limit' : 'limit-unseen';
        }
        $now = now();
        DB::table('company_overtime_requests')->insert([
            'id' => $id, 'company_id' => $viewer['companyId'], 'person_id' => $person->id, 'day' => $day, 'kind' => $kind, 'from_time' => $from, 'to_time' => $to,
            'asked_from' => $from, 'asked_to' => $to, 'reason_encrypted' => Crypt::encryptString($reason), 'state' => $isMe ? 'waiting' : 'agreed', 'entered_by_account_id' => $viewer['accountId'],
            'agreed_by_account_id' => $isMe ? null : $viewer['accountId'], 'agreed_at' => $isMe ? null : $now, 'agreed_before' => ! $isMe && $isAhead, 'over_limit' => ! $isMe && $passes,
            'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $this->history->record($viewer, $isMe ? 'asked' : 'arranged', ['requestId' => $id, 'personId' => (string) $person->id], ['from' => $from, 'to' => $to]);

        return 'saved';
    }

    /** Why these hours cannot stand for this person; null when they can. */
    private function problem(string $companyId, object $person, string $day, string $kind, string $from, string $to, ?string $exceptId): ?string
    {
        $current = $this->names->person($companyId, (string) $person->id);
        if (($current->started_on !== null && $day < $current->started_on) || ($current->left_on !== null && $day > $current->left_on)) {
            return 'not-working';
        }
        if ($this->months->isChecked((string) $person->id, substr($day, 0, 7))) {
            return 'month-checked';
        }
        if ($this->leave->on($companyId, $day, [(string) $person->id]) !== []) {
            return 'on-leave';
        }
        $span = OvertimeValues::span($from, $to);
        $date = CarbonImmutable::parse($day);
        $others = DB::table('company_overtime_requests')->where('person_id', $person->id)->whereIn('state', OvertimeHours::ACTIVE)
            ->when($exceptId !== null, static fn (Builder $query) => $query->where('id', '!=', $exceptId))
            ->whereBetween('day', [$date->subDay()->toDateString(), $date->addDay()->toDateString()])->get(['day', 'kind', 'from_time', 'to_time']);
        foreach ($others as $other) {
            $sameDay = (string) $other->day === $day;
            $offset = (int) $date->diffInDays((string) $other->day) * OvertimeValues::DAY;
            [$start, $end] = OvertimeValues::span($other->from_time, $other->to_time);
            // On one day only "before" and "after" go together.
            $fits = ! $sameDay || (in_array($kind, ['before', 'after'], true) && in_array($other->kind, ['before', 'after'], true) && $kind !== $other->kind);
            if (! $fits || OvertimeValues::overlap($span, [$start + $offset, $end + $offset]) > 0) {
                return 'overlap';
            }
        }

        return null;
    }

    /**
     * One step on one request: the person's lock first, then the row as it is now, the step, and its history line.
     *
     * @param  callable(array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool},object,object):(string|array{0:string,1:array<string,mixed>,2:array<string,mixed>|null,3:?string})  $step
     * @return array<string,mixed>
     */
    private function change(User $user, string $requestId, int $version, callable $step): array
    {
        $viewer = $this->access->viewer($user);
        $row = $viewer === null ? null : $this->row($viewer['companyId'], $requestId);
        if ($row === null || ! $this->mayRead($viewer, $row)) {
            return ['status' => 'inaccessible'];
        }
        $status = DB::transaction(function () use ($viewer, $row, $requestId, $version, $step): string {
            $this->names->lock((string) $row->person_id);
            DB::table('company_overtime_requests')->where('id', $requestId)->lockForUpdate()->value('id');
            $current = $this->row($viewer['companyId'], $requestId);
            if ($current === null || (int) $current->record_version !== $version) {
                return 'conflict';
            }
            if ($this->months->isChecked((string) $current->person_id, substr((string) $current->day, 0, 7))) {
                return 'month-checked';
            }
            $result = $step($viewer, $current, OvertimeHours::personOf($current));
            if (is_string($result)) {
                return $result;
            }
            [$action, $values, $details, $reason] = $result;
            DB::table('company_overtime_requests')->where('id', $requestId)->update([...$values, 'record_version' => $version + 1, 'updated_at' => now()]);
            $this->history->record($viewer, $action, ['requestId' => $requestId, 'personId' => (string) $current->person_id], $details, $reason);

            return 'saved';
        }, 3);

        return $status === 'saved' ? $this->show($user, $requestId) : ['status' => $status];
    }

    private function row(string $companyId, string $requestId): ?object
    {
        return $this->hours->read($companyId, $this->hours->rows($companyId)->where('request.id', $requestId))[0] ?? null;
    }

    /** @param array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool} $viewer */
    private function mayRead(array $viewer, object $row): bool
    {
        return $viewer['isHr'] || $viewer['isDirector'] || $viewer['personId'] === $row->person_id
            || in_array($viewer['accountId'], [$row->agreed_by_account_id, $row->extra_by_account_id, $row->closed_by_account_id], true) || $this->manages($viewer, OvertimeHours::personOf($row));
    }

    /** @param array{accountId:string} $viewer */
    private function manages(array $viewer, object $person): bool
    {
        return in_array($viewer['accountId'], $this->access->managers($person), true);
    }

    /**
     * Someone who may read the request but not take this step.
     *
     * @param  array{personId:?string}  $viewer
     */
    private function refusal(array $viewer, object $row): string
    {
        return $viewer['personId'] === $row->person_id ? 'own' : 'denied';
    }

    /**
     * @param  array{accountId:string}  $viewer
     * @return string|array{0:string,1:array<string,mixed>,2:null,3:string}
     */
    private function closing(array $viewer, string $state, mixed $reason): string|array
    {
        $why = PeopleValues::note($reason, 500);

        return $why === null ? 'invalid'
            : [$state, ['state' => $state, 'closed_by_account_id' => $viewer['accountId'], 'closed_at' => now(), 'answer_encrypted' => Crypt::encryptString($why)], null, $why];
    }

    private function isWithdrawable(object $row): bool
    {
        return $row->state === 'waiting' || ($row->state === 'agreed' && $this->isAhead($row));
    }

    private function isAhead(object $row): bool
    {
        return OvertimeValues::starts((string) $row->day, $row->from_time)->isFuture();
    }

    private function isDay(mixed $day): bool
    {
        $today = $this->people->today();

        return AttendanceValues::isDay($day) && $day >= $today->subDays(self::DAYS_BACK)->toDateString() && $day <= $today->addDays(self::DAYS_AHEAD)->toDateString();
    }
}
