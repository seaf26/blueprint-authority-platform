<?php

namespace App\Modules\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyAttendance\AttendanceRecord;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use App\Modules\CompanyPeople\PeopleValues;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * A leave request from asking to the last day (spec 377). The manager answers first and reads no type, reason or paper;
 * HR confirms the days. Nobody answers their own request, or one they wrote for somebody else. Nothing is paid here.
 */
final readonly class LeaveRequests
{
    /** Someone who was ill asks afterwards. HR has no such limit within the years it can open. */
    private const DAYS_BACK = 31;

    private const ACTIVE = ['waiting', 'agreed', 'approved'];

    private const LIMIT = 300;

    public function __construct(
        private LeaveAccess $access, private LeaveTypes $types, private LeaveDays $days, private LeaveHistory $history,
        private CompanyPeopleAccess $people, private AttendanceRecord $attendance,
    ) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->people->today();
        $day = $today->toDateString();
        $person = $viewer['personId'] === null ? null : $this->days->person($viewer['companyId'], $viewer['personId']);
        $rows = fn (string $state): array => $this->rows($viewer['companyId'])->where('request.state', $state)->orderBy('request.first_day')->limit(self::LIMIT)->get()->all();
        $toAgree = array_filter($rows('waiting'), fn (object $row): bool => in_array($viewer['accountId'], $this->access->managers(self::personOf($row), $row->entered_by_account_id), true));
        $toConfirm = $this->access->handlesDays($viewer) ? array_filter($rows('agreed'), fn (object $row): bool => $this->access->mayHandle($viewer, self::personOf($row))) : [];
        $agreed = $this->rows($viewer['companyId'])->where('request.agreed_by_account_id', $viewer['accountId'])->whereIn('request.state', ['agreed', 'approved'])->where('request.last_day', '>=', $day)->orderBy('request.first_day')->limit(self::LIMIT)->get()->all();
        $away = ! $viewer['isHr'] ? [] : $this->rows($viewer['companyId'])->where('request.state', 'approved')->where('request.last_day', '>=', $day)
            ->where('request.first_day', '<=', $today->addDays(31)->toDateString())->orderBy('request.first_day')->limit(self::LIMIT)->get()->all();
        $list = fn (array $found): array => array_values(array_map(fn (object $row): array => $this->present($viewer, $row), $found));

        return ['status' => 'ok', 'data' => [
            'today' => $day, 'earliest' => $today->subDays(self::DAYS_BACK)->toDateString(), 'isHr' => $viewer['isHr'], 'isDirector' => $viewer['isDirector'],
            'handlesDays' => $this->access->handlesDays($viewer),
            'typesWaiting' => $viewer['isDirector'] ? DB::table('company_leave_type_versions')->where('company_id', $viewer['companyId'])->where('state', 'waiting')->where('entered_by_account_id', '!=', $viewer['accountId'])->count() : 0,
            'me' => $person === null ? null : [
                'personId' => (string) $person->id, 'managers' => $this->days->labels($this->access->managers($person)),
                'years' => array_map(fn (int $year): array => ['year' => $year, 'types' => $this->days->balance($person, $year)], [$today->year, $today->year + 1]),
                'requests' => $list($this->rows($viewer['companyId'])->where('request.person_id', $person->id)->orderByDesc('request.first_day')->orderByDesc('request.created_at')->limit(50)->get()->all()),
            ],
            'colleagues' => $person === null && ! $viewer['isHr'] ? [] : $this->days->colleagues($viewer['companyId'], null),
            'toAgree' => $list($toAgree), 'toConfirm' => $list($toConfirm), 'agreed' => $list($agreed), 'away' => $list($away),
            'covering' => $person === null ? [] : $this->covering($viewer['companyId'], (string) $person->id, $day),
        ]];
    }

    /** @return array<string,mixed> */
    public function show(User $user, string $requestId): array
    {
        $viewer = $this->access->viewer($user);
        $row = $viewer === null ? null : $this->rows($viewer['companyId'])->where('request.id', $requestId)->first();
        if ($row === null || ! $this->mayRead($viewer, $row)) {
            return ['status' => 'inaccessible'];
        }
        $person = self::personOf($row);
        $isMe = $viewer['personId'] === $row->person_id;
        $mayAgree = $row->state === 'waiting' && in_array($viewer['accountId'], $this->access->managers($person, $row->entered_by_account_id), true);
        $handles = $this->access->mayHandle($viewer, $person);
        $active = in_array($row->state, self::ACTIVE, true);

        return ['status' => 'ok', 'data' => [
            ...$this->present($viewer, $row), 'today' => $this->people->today()->toDateString(), 'isMe' => $isMe,
            'waitsFor' => match (true) {
                ! $isMe && ! $viewer['isHr'] => [],
                $row->state === 'waiting' => $this->days->labels($this->access->managers($person, $row->entered_by_account_id)),
                $row->state === 'agreed' => $this->days->labels($this->access->confirmers($person)),
                default => [],
            },
            'mayAgree' => $mayAgree, 'mayConfirm' => $row->state === 'agreed' && $handles, 'mayRefuse' => $mayAgree || ($row->state === 'agreed' && $handles),
            'mayWithdraw' => $isMe && $this->isWithdrawable($row), 'mayCancel' => $active && $handles, 'mayEndEarly' => $row->state === 'approved' && $handles && $row->first_day < $row->last_day,
            'mayAddPaper' => $active && ($isMe || $viewer['isHr']),
            'mayRemovePaper' => $row->paper_id !== null && ($viewer['isHr'] || ($isMe && in_array($row->state, ['waiting', 'agreed'], true))),
            'tasks' => $mayAgree || $row->agreed_by_account_id === $viewer['accountId'] ? $this->tasks($person, $row->first_day, $row->last_day) : null,
            'colleagues' => $mayAgree ? $this->days->colleagues($viewer['companyId'], (string) $person->id) : [],
            'countedDays' => $isMe || $viewer['isHr'] || $handles ? LeaveValues::count($row->first_day, $row->last_day, LeaveTypes::uncounted($row)) : null,
            'balance' => $isMe || $viewer['isHr'] || $handles ? $this->balanceOf($person, $row) : null,
            'otherMarks' => $viewer['isHr'] || $handles ? $this->otherMarks($row) : [],
            'history' => $isMe || $viewer['isHr'] ? $this->history->ofRequest($requestId) : [],
        ]];
    }

    /** @return array<string,mixed> */
    public function ask(User $user, mixed $value): array
    {
        $viewer = $this->access->viewer($user);
        if ($viewer === null || ($viewer['personId'] === null && ! $viewer['isHr'])) {
            return ['status' => 'inaccessible'];
        }
        if (! PeopleValues::hasExactly($value, ['coverPersonId', 'firstDay', 'lastDay', 'personId', 'reason', 'typeId']) || ! is_string($value['personId'])
            || ! is_string($value['typeId']) || ! LeaveValues::isRange($value['firstDay'], $value['lastDay'])) {
            return ['status' => 'invalid'];
        }
        ['personId' => $personId, 'firstDay' => $first, 'lastDay' => $last] = $value;
        $isMe = $viewer['personId'] === $personId;
        $person = $isMe || $viewer['isHr'] ? $this->days->person($viewer['companyId'], $personId) : null;
        if ($person === null) {
            return ['status' => 'inaccessible'];
        }
        $year = (int) substr($first, 0, 4);
        $reason = $value['reason'] === null ? null : PeopleValues::note($value['reason'], 500);
        $works = ($person->started_on === null || $first >= $person->started_on) && ($person->left_on === null || $last <= $person->left_on);
        if (($value['reason'] !== null && $reason === null) || ! $this->days->isYear($year) || ! $works || ! $this->isCover($viewer['companyId'], $personId, $value['coverPersonId'])
            || (! $viewer['isHr'] && $first < $this->people->today()->subDays(self::DAYS_BACK)->toDateString())) {
            return ['status' => 'invalid'];
        }
        if ((int) substr($last, 0, 4) !== $year) {
            return ['status' => 'two-years'];
        }
        $type = $this->types->inForce($viewer['companyId'], $year)->get($value['typeId']);
        if ($type === null || ! (bool) $type->is_offered) {
            return ['status' => 'type-off'];
        }
        $days = LeaveValues::count($first, $last, LeaveTypes::uncounted($type));
        if ($days === 0) {
            return ['status' => 'no-days'];
        }
        if ($this->access->managers($person, $viewer['accountId']) === [] || $this->access->confirmers($person) === []) {
            return ['status' => 'no-manager'];
        }

        $id = (string) Str::uuid();
        $status = DB::transaction(function () use ($viewer, $person, $type, $value, $year, $days, $reason, $id): string {
            $this->days->lock((string) $person->id);
            if (DB::table('company_leave_requests')->where('person_id', $person->id)->whereIn('state', self::ACTIVE)
                ->where('first_day', '<=', $value['lastDay'])->where('last_day', '>=', $value['firstDay'])->exists()) {
                return 'overlap';
            }
            $balance = $this->balance($person, $year, (string) $type->type_id);
            if ($balance['left'] !== null && $days > $balance['left'] - $balance['waiting']) {
                return 'not-enough';
            }
            $now = now();
            DB::table('company_leave_requests')->insert([
                'id' => $id, 'company_id' => $viewer['companyId'], 'person_id' => $person->id, 'type_id' => $type->type_id, 'type_version_id' => $type->id, 'year' => $year,
                'first_day' => $value['firstDay'], 'last_day' => $value['lastDay'], 'asked_last_day' => $value['lastDay'], 'days' => $days,
                'reason_encrypted' => $reason === null ? null : Crypt::encryptString($reason), 'cover_person_id' => $value['coverPersonId'], 'state' => 'waiting',
                'entered_by_account_id' => $viewer['accountId'], 'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->history->record($viewer, 'asked', ['requestId' => $id, 'personId' => (string) $person->id], ['firstDay' => $value['firstDay'], 'lastDay' => $value['lastDay'], 'days' => $days]);

            return 'saved';
        }, 3);

        return $status === 'saved' ? $this->show($user, $id) : ['status' => $status];
    }

    /**
     * The manager agrees and may name who covers. With tasks due and nobody covering, that has to be said once.
     *
     * @return array<string,mixed>
     */
    public function agree(User $user, string $requestId, mixed $coverId, mixed $uncoveredSeen, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($coverId, $uncoveredSeen): string|array {
            if ($row->state !== 'waiting') {
                return 'conflict';
            }
            if (! in_array($viewer['accountId'], $this->access->managers($person, $row->entered_by_account_id), true)) {
                return $this->refusal($viewer, $row);
            }
            if (! is_bool($uncoveredSeen) || ! $this->isCover($viewer['companyId'], (string) $row->person_id, $coverId)) {
                return 'invalid';
            }
            if ($coverId === null && ! $uncoveredSeen && $this->tasks($person, $row->first_day, $row->last_day) !== []) {
                return 'uncovered';
            }

            return ['agreed', ['state' => 'agreed', 'cover_person_id' => $coverId, 'agreed_by_account_id' => $viewer['accountId'], 'agreed_at' => now()], null, null];
        });
    }

    /** @return array<string,mixed> */
    public function refuse(User $user, string $requestId, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($reason): string|array {
            if (! in_array($row->state, ['waiting', 'agreed'], true)) {
                return 'conflict';
            }
            $may = $row->state === 'waiting' ? in_array($viewer['accountId'], $this->access->managers($person, $row->entered_by_account_id), true) : $this->access->mayHandle($viewer, $person);
            if (! $may) {
                return $this->refusal($viewer, $row);
            }

            return $this->closing($viewer, 'refused', $reason, []);
        });
    }

    /**
     * HR settles the number of days and the leave stands: it is taken from the balance and shows in attendance.
     *
     * @return array<string,mixed>
     */
    public function confirm(User $user, string $requestId, mixed $days, mixed $note, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($days, $note): string|array {
            if ($row->state !== 'agreed') {
                return 'conflict';
            }
            if (! $this->access->mayHandle($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }
            $why = $note === null ? null : PeopleValues::note($note, 500);
            if (! $this->isCount($days, $row->first_day, $row->last_day) || ($note !== null && $why === null)
                || ($why === null && $days !== LeaveValues::count($row->first_day, $row->last_day, LeaveTypes::uncounted($row)))) {
                return 'invalid';
            }
            $balance = $this->balanceOf($person, $row);
            if ($balance !== null && $balance['hasAmount'] && $balance['left'] === null) {
                return 'days-missing';
            }
            if ($balance !== null && $balance['left'] !== null && $balance['left'] < $days) {
                return 'not-enough';
            }
            $this->turnAbsencesIntoLeave($viewer, $row);

            return ['confirmed', ['state' => 'approved', 'days' => $days, 'confirmed_by_account_id' => $viewer['accountId'], 'confirmed_at' => now()], ['days' => $days], $why];
        });
    }

    /** @return array<string,mixed> */
    public function withdraw(User $user, string $requestId, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row): string|array {
            if ($viewer['personId'] !== $row->person_id) {
                return $this->refusal($viewer, $row);
            }

            return $this->isWithdrawable($row) ? ['withdrawn', ['state' => 'withdrawn', 'closed_by_account_id' => $viewer['accountId'], 'closed_at' => now()], null, null] : 'conflict';
        });
    }

    /** @return array<string,mixed> */
    public function cancel(User $user, string $requestId, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($reason): string|array {
            if (! $this->access->mayHandle($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }

            return in_array($row->state, self::ACTIVE, true) ? $this->closing($viewer, 'cancelled', $reason, []) : 'conflict';
        });
    }

    /**
     * Someone came back early: the leave gets a new last day and the days that were not used go back.
     *
     * @return array<string,mixed>
     */
    public function endEarly(User $user, string $requestId, mixed $lastDay, mixed $days, mixed $reason, int $version): array
    {
        return $this->change($user, $requestId, $version, function (array $viewer, object $row, object $person) use ($lastDay, $days, $reason): string|array {
            if (! $this->access->mayHandle($viewer, $person)) {
                return $this->refusal($viewer, $row);
            }
            if ($row->state !== 'approved') {
                return 'conflict';
            }
            $why = PeopleValues::note($reason, 500);
            if ($why === null || ! LeaveValues::isRange($row->first_day, $lastDay) || $lastDay >= $row->last_day || ! $this->isCount($days, $row->first_day, $lastDay) || $days > (int) $row->days) {
                return 'invalid';
            }

            return ['ended-early', ['last_day' => $lastDay, 'days' => $days, 'answer_encrypted' => Crypt::encryptString($why)], ['lastDay' => $lastDay, 'days' => $days], $why];
        });
    }

    /**
     * One step on one request: the person's lock first, then the row as it is now, the step, and its history line.
     *
     * @param  callable(array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool},object,object):(string|array{0:string,1:array<string,mixed>,2:array<string,mixed>|null,3:?string})  $step
     * @return array<string,mixed>
     */
    public function change(User $user, string $requestId, int $version, callable $step): array
    {
        $viewer = $this->access->viewer($user);
        $row = $viewer === null ? null : $this->rows($viewer['companyId'])->where('request.id', $requestId)->first();
        if ($row === null || ! $this->mayRead($viewer, $row)) {
            return ['status' => 'inaccessible'];
        }
        $status = DB::transaction(function () use ($viewer, $row, $version, $step): string {
            $this->days->lock((string) $row->person_id);
            DB::table('company_leave_requests')->where('id', $row->id)->lockForUpdate()->value('id');
            $current = $this->rows($viewer['companyId'])->where('request.id', $row->id)->firstOrFail();
            if ((int) $current->record_version !== $version) {
                return 'conflict';
            }
            $result = $step($viewer, $current, self::personOf($current));
            if (is_string($result)) {
                return $result;
            }
            [$action, $values, $details, $reason] = $result;
            DB::table('company_leave_requests')->where('id', $row->id)->update([...$values, 'record_version' => $version + 1, 'updated_at' => now()]);
            $this->history->record($viewer, $action, ['requestId' => (string) $row->id, 'personId' => (string) $row->person_id], $details, $reason);

            return 'saved';
        }, 3);

        return $status === 'saved' ? $this->show($user, $requestId) : ['status' => $status];
    }

    /** @param array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool} $viewer */
    public function mayRead(array $viewer, object $row): bool
    {
        return $viewer['isHr'] || $viewer['personId'] === $row->person_id || in_array($viewer['accountId'], [$row->agreed_by_account_id, $row->closed_by_account_id], true)
            || $this->access->mayHandle($viewer, self::personOf($row)) || in_array($viewer['accountId'], $this->access->managers(self::personOf($row), $row->entered_by_account_id), true);
    }

    /** @return Builder requests with the person, the cover, the type as it was asked for, and who did what */
    public function rows(string $companyId): Builder
    {
        return DB::table('company_leave_requests as request')->join('company_people as person', 'person.id', '=', 'request.person_id')
            ->join('company_leave_type_versions as type', 'type.id', '=', 'request.type_version_id')->leftJoin('company_people as cover', 'cover.id', '=', 'request.cover_person_id')
            ->leftJoin('customer_accounts as enterer', 'enterer.id', '=', 'request.entered_by_account_id')->leftJoin('customer_accounts as agreer', 'agreer.id', '=', 'request.agreed_by_account_id')
            ->leftJoin('customer_accounts as confirmer', 'confirmer.id', '=', 'request.confirmed_by_account_id')->leftJoin('customer_accounts as closer', 'closer.id', '=', 'request.closed_by_account_id')
            ->where('request.company_id', $companyId)->select([
                'request.*', 'person.name_ar as person_ar', 'person.name_en as person_en', 'person.job_ar as person_job_ar', 'person.job_en as person_job_en',
                'person.project_id as person_project', 'person.customer_account_id as person_account', 'person.started_on as person_started', 'person.left_on as person_left',
                'type.name_ar as type_ar', 'type.name_en as type_en', 'type.uncounted_weekdays', 'type.asks_paper', 'cover.name_ar as cover_ar', 'cover.name_en as cover_en',
                'enterer.label as entered_by', 'agreer.label as agreed_by', 'confirmer.label as confirmed_by', 'closer.label as closed_by',
            ]);
    }

    /** The person of a request, as a row of company_people. */
    public static function personOf(object $row): object
    {
        return (object) [
            'id' => (string) $row->person_id, 'company_id' => (string) $row->company_id, 'project_id' => $row->person_project, 'customer_account_id' => $row->person_account,
            'started_on' => $row->person_started, 'left_on' => $row->person_left, 'name_ar' => $row->person_ar, 'name_en' => $row->person_en, 'job_ar' => $row->person_job_ar, 'job_en' => $row->person_job_en,
        ];
    }

    /**
     * What this reader may know. The manager reads dates and never the type; only HR and the person read the reason,
     * the paper and why HR said no.
     *
     * @param  array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}  $viewer
     * @return array<string,mixed>
     */
    private function present(array $viewer, object $row): array
    {
        $isMe = $viewer['personId'] === $row->person_id;
        $private = $isMe || $viewer['isHr'];
        $seesType = $private || $this->access->mayHandle($viewer, self::personOf($row));

        return [
            'id' => (string) $row->id, 'state' => $row->state, 'person' => LeaveDays::name(self::personOf($row)),
            'firstDay' => (string) $row->first_day, 'lastDay' => (string) $row->last_day, 'askedLastDay' => (string) $row->asked_last_day, 'days' => (int) $row->days,
            'type' => $seesType ? ['id' => (string) $row->type_id, 'nameAr' => $row->type_ar, 'nameEn' => $row->type_en, 'asksPaper' => (bool) $row->asks_paper] : null,
            'cover' => $row->cover_person_id === null ? null : ['id' => (string) $row->cover_person_id, 'nameAr' => $row->cover_ar, 'nameEn' => $row->cover_en],
            'askedAt' => $row->created_at, 'enteredBy' => $row->entered_by_account_id === $row->person_account ? null : $row->entered_by,
            'agreedBy' => $row->agreed_by, 'agreedAt' => $row->agreed_at, 'confirmedBy' => $row->confirmed_by, 'confirmedAt' => $row->confirmed_at,
            'closedBy' => $row->closed_by, 'closedAt' => $row->closed_at,
            'answer' => $row->answer_encrypted !== null && ($private || $row->closed_by_account_id === $viewer['accountId']) ? Crypt::decryptString($row->answer_encrypted) : null,
            'reason' => $private && $row->reason_encrypted !== null ? Crypt::decryptString($row->reason_encrypted) : null,
            'paper' => $private && $row->paper_id !== null ? ['name' => $row->paper_name, 'mediaType' => $row->paper_media_type] : null,
            'recordVersion' => (int) $row->record_version,
        ];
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
     * @param  array<string,mixed>  $values
     * @return string|array{0:string,1:array<string,mixed>,2:null,3:string}
     */
    private function closing(array $viewer, string $state, mixed $reason, array $values): string|array
    {
        $why = PeopleValues::note($reason, 500);

        return $why === null ? 'invalid'
            : [$state, [...$values, 'state' => $state, 'closed_by_account_id' => $viewer['accountId'], 'closed_at' => now(), 'answer_encrypted' => Crypt::encryptString($why)], null, $why];
    }

    private function isWithdrawable(object $row): bool
    {
        return in_array($row->state, ['waiting', 'agreed'], true) || ($row->state === 'approved' && (string) $row->first_day > $this->people->today()->toDateString());
    }

    private function isCount(mixed $days, string $first, string $last): bool
    {
        return is_int($days) && $days >= 1 && $days <= LeaveValues::count($first, $last, []);
    }

    private function isCover(string $companyId, string $personId, mixed $coverId): bool
    {
        return $coverId === null || (is_string($coverId) && in_array($coverId, array_column($this->days->colleagues($companyId, $personId), 'id'), true));
    }

    /** @return array<string,mixed>|null null when the type no longer counts in that year */
    private function balanceOf(object $person, object $row): ?array
    {
        return $this->balance($person, (int) $row->year, (string) $row->type_id);
    }

    /** @return array<string,mixed>|null */
    private function balance(object $person, int $year, string $typeId): ?array
    {
        foreach ($this->days->balance($person, $year) as $balance) {
            if ($balance['typeId'] === $typeId) {
                return $balance;
            }
        }

        return null;
    }

    /**
     * Open staff tasks of the person that are due in the leave, so somebody can cover them.
     *
     * @return list<array{id:string,number:int,title:string,dueDate:string,project:?string}>
     */
    private function tasks(object $person, string $first, string $last): array
    {
        return $person->customer_account_id === null ? [] : DB::table('contract_staff_tasks as task')->leftJoin('projects as project', 'project.id', '=', 'task.project_id')
            ->where('task.company_id', $person->company_id)->where('task.assigned_to_customer_account_id', $person->customer_account_id)->where('task.status', 'open')
            ->whereBetween('task.due_date', [$first, $last])->orderBy('task.due_date')->orderBy('task.id')->limit(100)->get(['task.id', 'task.task_number', 'task.title', 'task.due_date', 'project.label'])
            ->map(static fn (object $task): array => ['id' => (string) $task->id, 'number' => (int) $task->task_number, 'title' => (string) $task->title, 'dueDate' => (string) $task->due_date, 'project' => $task->label])->values()->all();
    }

    /**
     * Whose tasks this person covers now or soon. It does not say why the colleague is away.
     *
     * @return list<array<string,mixed>>
     */
    private function covering(string $companyId, string $personId, string $today): array
    {
        return $this->rows($companyId)->where('request.cover_person_id', $personId)->where('request.state', 'approved')->where('request.last_day', '>=', $today)
            ->orderBy('request.first_day')->limit(50)->get()->map(fn (object $row): array => [
                'id' => (string) $row->id, 'person' => LeaveDays::name(self::personOf($row)), 'firstDay' => (string) $row->first_day, 'lastDay' => (string) $row->last_day,
                'tasks' => $this->tasks(self::personOf($row), $row->first_day, $row->last_day),
            ])->values()->all();
    }

    /**
     * A day already marked absent becomes a day on leave; the old mark stays in the attendance history. A day the person
     * was marked present is left alone and shown to HR.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     */
    private function turnAbsencesIntoLeave(array $viewer, object $row): void
    {
        $absences = DB::table('company_attendance_marks as mark')->join('company_attendance_days as attendance_day', 'attendance_day.id', '=', 'mark.attendance_day_id')
            ->where('mark.person_id', $row->person_id)->where('mark.status', 'absent')->whereBetween('mark.day', [$row->first_day, $row->last_day])
            ->orderBy('mark.day')->get(['mark.id', 'mark.day', 'attendance_day.place_key']);
        foreach ($absences as $absence) {
            $day = $this->attendance->lockDay($viewer['companyId'], (string) $absence->place_key, (string) $absence->day);
            $mark = DB::table('company_attendance_marks')->where('id', $absence->id)->lockForUpdate()->first();
            if ($mark !== null && $mark->status === 'absent') {
                $this->attendance->write($viewer, $day, (string) $row->person_id, $mark, AttendanceRecord::LEAVE, $day->state === 'closed' ? 'corrected' : 'changed', 'leave');
            }
        }
    }

    /**
     * Days where attendance says something else than this leave: at work or absent during it, or on leave after it ended.
     *
     * @return list<array{day:string,status:string}>
     */
    private function otherMarks(object $row): array
    {
        $covers = $row->state === 'approved';

        return ! $covers && $row->state !== 'cancelled' && $row->state !== 'agreed' ? [] : DB::table('company_attendance_marks')->where('person_id', $row->person_id)
            ->whereBetween('day', [$row->first_day, $row->asked_last_day])->orderBy('day')->get(['day', 'status', 'source'])
            ->filter(static fn (object $mark): bool => match (true) {
                $row->state === 'agreed' => $mark->status === 'present',
                $covers && $mark->day <= $row->last_day => $mark->status !== 'leave',
                default => $mark->status === 'leave' && $mark->source === 'leave',
            })->map(static fn (object $mark): array => ['day' => (string) $mark->day, 'status' => (string) $mark->status])->values()->all();
    }
}
