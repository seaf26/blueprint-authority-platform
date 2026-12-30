<?php

namespace App\Modules\CompanyPeople;

use App\Models\User;
use App\Modules\CompanyLeave\LeaveAccess;
use App\Modules\CompanyLoans\LoanAccess;
use App\Modules\DailyWorkers\WorkerAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** The company's own people (spec 368): the list everyone in the company sees, and the full record for HR and the person. */
final readonly class CompanyPeople
{
    private const PEOPLE_LIMIT = 2000;

    private const HISTORY_LIMIT = 100;

    public function __construct(private CompanyPeopleAccess $access, private WorkerAccess $workers, private LeaveAccess $leave, private LoanAccess $loans) {}

    /** @return array<string,mixed> */
    public function overview(User $user): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        $data = [
            'enabled' => $member['enabled'], 'canSwitch' => $member['canSwitch'], 'canManage' => $member['canManage'],
            'settingsVersion' => $member['settingsVersion'], 'myPersonId' => $member['personId'],
            'people' => [], 'projects' => [], 'accounts' => [],
        ];
        if (! $member['enabled']) {
            return ['status' => 'ok', 'data' => $data];
        }

        $today = $this->access->today()->toDateString();
        $people = DB::table('company_people')->where('company_id', $member['companyId'])
            ->when(! $member['canManage'], fn (Builder $query) => $query->where(
                fn (Builder $here) => $here->whereNull('left_on')->orWhere('left_on', '>=', $today)))
            ->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->limit(self::PEOPLE_LIMIT)->get();
        if ($member['canManage']) {
            $data['projects'] = $this->projects($member['companyId']);
            $data['accounts'] = $this->accounts($member['companyId']);
            $labels = array_column($data['projects'], 'label', 'id');
            $papers = $this->paperCounts($member['companyId'], $today);
            $corrections = DB::table('company_person_corrections')->where('company_id', $member['companyId'])->where('state', 'open')
                ->selectRaw('person_id, COUNT(*) as total')->groupBy('person_id')->pluck('total', 'person_id');
            $data['people'] = $people->map(fn (object $row): array => [
                ...$this->name($row),
                'projectLabel' => $row->project_id === null ? null : ($labels[$row->project_id] ?? null),
                'startedOn' => $row->started_on, 'leftOn' => $row->left_on, 'hasLeft' => $row->left_on !== null && $row->left_on < $today,
                'hasSignIn' => $row->customer_account_id !== null,
                'endedPapers' => (int) ($papers[$row->id]->ended ?? 0), 'endingPapers' => (int) ($papers[$row->id]->ending ?? 0),
                'openCorrections' => (int) ($corrections[$row->id] ?? 0),
            ])->all();

            return ['status' => 'ok', 'data' => $data];
        }

        $unsafe = $this->endedSafetyPeople($member, $today);
        $data['people'] = $people->map(fn (object $row): array => [
            ...$this->name($row), ...(in_array((string) $row->id, $unsafe, true) ? ['safetyEnded' => true] : []),
        ])->all();

        return ['status' => 'ok', 'data' => $data];
    }

    /**
     * Only the switch: whether the side menu shows People, Attendance (spec 371), Daily workers (spec 373), Leave (spec 377),
     * Overtime (spec 378) and Loans (spec 379).
     *
     * @return array<string,mixed>
     */
    public function settings(User $user): array
    {
        $member = $this->access->member($user);
        // The same people have a part in leave and in overtime.
        $hasRequests = $this->leave->viewer($user) !== null;

        return $member === null ? ['status' => 'inaccessible'] : ['status' => 'ok', 'data' => [
            'enabled' => $member['enabled'], 'canSwitch' => $member['canSwitch'],
            'attendance' => $member['enabled'] && ($member['canManage'] || $member['personId'] !== null
                || $this->access->roleProjects($member['accountId'], $member['companyId'], CompanyPeopleAccess::ROLL_CALL_ROLES) !== []),
            'workers' => $this->workers->viewer($user) !== null,
            'leave' => $hasRequests, 'overtime' => $hasRequests, 'loans' => $this->loans->viewer($user) !== null,
        ]];
    }

    /** @return array<string,mixed> */
    public function setEnabled(User $user, mixed $enabled, int $version): array
    {
        $member = $this->access->member($user);
        if ($member === null) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canSwitch']) {
            return ['status' => 'denied'];
        }
        if (! is_bool($enabled)) {
            return ['status' => 'invalid'];
        }
        $changed = DB::transaction(function () use ($member, $enabled, $version): bool {
            // The company row is locked, so two first switches cannot both insert.
            DB::table('companies')->where('id', $member['companyId'])->lockForUpdate()->value('id');
            $row = DB::table('company_hr_settings')->where('company_id', $member['companyId'])->first();
            if (($row === null ? 0 : (int) $row->record_version) !== $version) {
                return false;
            }
            DB::table('company_hr_settings')->updateOrInsert(['company_id' => $member['companyId']], [
                'enabled' => $enabled, 'record_version' => $version + 1, 'changed_by_account_id' => $member['accountId'],
                'created_at' => $row->created_at ?? now(), 'updated_at' => now(),
            ]);
            $this->access->record($member, $enabled ? 'hr-on' : 'hr-off', null);

            return true;
        });

        return $changed ? $this->overview($user) : ['status' => 'conflict'];
    }

    /** @return array<string,mixed> */
    public function savePerson(User $user, ?string $personId, mixed $value, int $version): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled']) {
            return ['status' => 'inaccessible'];
        }
        if (! $member['canManage']) {
            return ['status' => 'denied'];
        }
        $row = PeopleValues::person($value);
        if ($row === null) {
            return ['status' => 'invalid'];
        }

        $result = DB::transaction(function () use ($member, $personId, $row, $version): array {
            DB::table('companies')->where('id', $member['companyId'])->lockForUpdate()->value('id');
            $current = $personId === null ? null
                : DB::table('company_people')->where('id', $personId)->where('company_id', $member['companyId'])->lockForUpdate()->first();
            if ($personId !== null && $current === null) {
                return ['status' => 'inaccessible'];
            }
            if (($current === null ? 0 : (int) $current->record_version) !== $version) {
                return ['status' => 'conflict'];
            }
            // A kept project or sign-in stays allowed after the company or the person left it; only a new choice is checked.
            if ($row['project_id'] !== null && $row['project_id'] !== $current?->project_id
                && ! in_array($row['project_id'], array_column($this->projects($member['companyId']), 'id'), true)) {
                return ['status' => 'invalid'];
            }
            if ($row['customer_account_id'] !== null && $row['customer_account_id'] !== $current?->customer_account_id) {
                if (! DB::table('customer_accounts')->where('id', $row['customer_account_id'])->where('company_id', $member['companyId'])->where('status', 'active')->exists()) {
                    return ['status' => 'invalid'];
                }
                if (DB::table('company_people')->where('customer_account_id', $row['customer_account_id'])->exists()) {
                    return ['status' => 'linked'];
                }
            }

            $now = now();
            if ($current === null) {
                $id = (string) Str::uuid();
                DB::table('company_people')->insert([
                    'id' => $id, 'company_id' => $member['companyId'], ...$row, 'record_version' => 1,
                    'created_by_account_id' => $member['accountId'], 'created_at' => $now, 'updated_at' => $now,
                ]);
                $this->access->record($member, 'record-added', $id);

                return ['status' => 'saved', 'id' => $id];
            }
            $fields = array_values(array_filter(array_keys($row), static fn (string $field): bool => $row[$field] !== $current->{$field}));
            if ($fields !== []) {
                DB::table('company_people')->where('id', $current->id)->update([...$row, 'record_version' => $version + 1, 'updated_at' => $now]);
                $this->access->record($member, 'record-changed', (string) $current->id, null, ['fields' => $fields]);
            }

            return ['status' => 'saved', 'id' => (string) $current->id];
        });

        return $result['status'] === 'saved' ? $this->show($user, $result['id']) : $result;
    }

    /**
     * The full record, for the HR Officer and for the person.
     *
     * @return array<string,mixed>
     */
    public function show(User $user, string $personId): array
    {
        $member = $this->access->member($user);
        if ($member === null || ! $member['enabled'] || (! $member['canManage'] && $member['personId'] !== $personId)) {
            return ['status' => 'inaccessible'];
        }
        $row = DB::table('company_people')->where('id', $personId)->where('company_id', $member['companyId'])->first();
        if ($row === null) {
            return ['status' => 'inaccessible'];
        }
        $today = $this->access->today();

        return ['status' => 'ok', 'data' => [
            'canManage' => $member['canManage'], 'isMe' => $member['personId'] === $personId,
            'person' => [
                ...$this->name($row), 'projectId' => $row->project_id,
                'projectLabel' => $row->project_id === null ? null : DB::table('projects')->where('id', $row->project_id)->value('label'),
                'startedOn' => $row->started_on, 'leftOn' => $row->left_on, 'hasLeft' => $row->left_on !== null && $row->left_on < $today->toDateString(),
                'accountId' => $member['canManage'] ? $row->customer_account_id : null,
                'accountLabel' => $row->customer_account_id === null ? null : DB::table('customer_accounts')->where('id', $row->customer_account_id)->value('label'),
                'recordVersion' => (int) $row->record_version,
            ],
            'papers' => DB::table('company_person_papers')->where('person_id', $personId)->whereIn('state', ['current', 'replaced'])
                ->orderBy('state')->orderByRaw('valid_until IS NULL')->orderBy('valid_until')->orderByDesc('created_at')->get()
                ->map(static fn (object $paper): array => [
                    'id' => (string) $paper->id, 'kind' => $paper->kind, 'title' => $paper->title, 'isSafety' => (bool) $paper->is_safety,
                    'hasNumber' => $paper->number_encrypted !== null, 'validUntil' => $paper->valid_until,
                    'status' => PersonPapers::status($paper->valid_until, $today), 'isCurrent' => $paper->state === 'current',
                    'fileName' => $paper->file_name, 'fileMediaType' => $paper->file_media_type,
                    'recordVersion' => (int) $paper->record_version, 'addedAt' => $paper->created_at,
                ])->all(),
            'corrections' => DB::table('company_person_corrections')->where('person_id', $personId)->orderByRaw("state = 'open' DESC")->orderByDesc('created_at')->limit(20)->get()
                ->map(static fn (object $correction): array => [
                    'id' => (string) $correction->id, 'message' => Crypt::decryptString($correction->message_encrypted), 'state' => $correction->state,
                    'answer' => $correction->answer_encrypted === null ? null : Crypt::decryptString($correction->answer_encrypted),
                    'recordVersion' => (int) $correction->record_version, 'askedAt' => $correction->created_at, 'decidedAt' => $correction->decided_at,
                ])->all(),
            'history' => DB::table('company_people_history as history')
                ->leftJoin('customer_accounts as actor', 'actor.id', '=', 'history.actor_account_id')
                ->leftJoin('company_person_papers as paper', 'paper.id', '=', 'history.paper_id')
                ->where('history.person_id', $personId)->orderByDesc('history.id')->limit(self::HISTORY_LIMIT)
                ->get(['history.id', 'history.action', 'history.details', 'history.occurred_at', 'actor.label as actor', 'paper.kind', 'paper.title'])
                ->map(static fn (object $line): array => [
                    'id' => (string) $line->id, 'action' => $line->action, 'by' => $line->actor, 'paperKind' => $line->kind, 'paperTitle' => $line->title,
                    'fields' => $line->details === null ? [] : (json_decode($line->details, true)['fields'] ?? []), 'at' => $line->occurred_at,
                ])->all(),
        ]];
    }

    /** @return array{id:string,nameAr:?string,nameEn:?string,jobAr:?string,jobEn:?string} */
    private function name(object $row): array
    {
        return ['id' => (string) $row->id, 'nameAr' => $row->name_ar, 'nameEn' => $row->name_en, 'jobAr' => $row->job_ar, 'jobEn' => $row->job_en];
    }

    /**
     * Projects the company owns, designs, supervises or builds.
     *
     * @return list<array{id:string,label:string}>
     */
    private function projects(string $companyId): array
    {
        return DB::table('projects')
            ->where(fn (Builder $query) => $query->where('owner_company_id', $companyId)
                ->orWhereIn('id', DB::table('design_appointments')->where('consultant_company_id', $companyId)->where('status', 'active')->select('project_id'))
                ->orWhereIn('id', DB::table('execution_appointments')->where('company_id', $companyId)->where('status', 'active')->select('project_id'))
                ->orWhereIn('id', DB::table('contracts')->where('awarded_company_id', $companyId)->select('project_id')))
            ->orderBy('label')->limit(500)->get(['id', 'label'])
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'label' => (string) $row->label])->values()->all();
    }

    /**
     * Company members with a sign-in and no record yet, so a name is not typed twice.
     *
     * @return list<array{id:string,label:string}>
     */
    private function accounts(string $companyId): array
    {
        return DB::table('customer_accounts')->where('company_id', $companyId)->where('status', 'active')
            ->whereNotIn('id', DB::table('company_people')->whereNotNull('customer_account_id')->select('customer_account_id'))
            ->orderBy('label')->limit(500)->get(['id', 'label'])
            ->map(static fn (object $row): array => ['id' => (string) $row->id, 'label' => (string) $row->label])->values()->all();
    }

    /** @return array<string,object> person id => {ended, ending} */
    private function paperCounts(string $companyId, string $today): array
    {
        $soon = $this->access->today()->addDays(PersonPapers::SOON_DAYS)->toDateString();

        return DB::table('company_person_papers')->where('company_id', $companyId)->where('state', 'current')->whereNotNull('valid_until')
            ->selectRaw('person_id, SUM(valid_until < ?) as ended, SUM(valid_until >= ? AND valid_until <= ?) as ending', [$today, $today, $soon])
            ->groupBy('person_id')->get()->keyBy('person_id')->all();
    }

    /**
     * For a Site Manager: people on their projects whose safety paper has ended.
     *
     * @param  array{accountId:string,companyId:string}  $member
     * @return list<string>
     */
    private function endedSafetyPeople(array $member, string $today): array
    {
        $projects = $this->access->siteManagerProjects($member['accountId'], $member['companyId']);

        return $projects === [] ? [] : DB::table('company_person_papers as paper')->join('company_people as person', 'person.id', '=', 'paper.person_id')
            ->where('paper.company_id', $member['companyId'])->where('paper.state', 'current')->where('paper.is_safety', true)
            ->where('paper.valid_until', '<', $today)->whereIn('person.project_id', $projects)
            ->distinct()->pluck('person.id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }
}
