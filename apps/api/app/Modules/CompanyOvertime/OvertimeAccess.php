<?php

namespace App\Modules\CompanyOvertime;

use App\Models\User;
use App\Modules\CompanyLeave\LeaveAccess;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who agrees overtime and who reads it (spec 378). The parts of a company are the ones leave uses; only the order of the
 * managers differs: on site the Site Manager comes first. Nobody ever answers for themselves.
 */
final readonly class OvertimeAccess
{
    public function __construct(private LeaveAccess $leave, private CompanyPeopleAccess $people) {}

    /** @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}|null */
    public function viewer(User $user): ?array
    {
        return $this->leave->viewer($user);
    }

    /** @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool} */
    public function viewerFor(string $accountId, string $companyId, ?string $personId, bool $isHr): array
    {
        return $this->leave->viewerFor($accountId, $companyId, $personId, $isHr);
    }

    /** @param array{accountId:string,companyId:string} $viewer */
    public function mayCheckMonth(array $viewer, object $person): bool
    {
        return $this->monthsOf($viewer)($person);
    }

    /**
     * Whose month this reader checks, read once for a whole list: HR everyone's but their own; a director that of the only
     * HR Officer. The same people who confirm leave.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @return \Closure(object):bool
     */
    public function monthsOf(array $viewer): \Closure
    {
        $officers = $this->leave->hrOfficers($viewer['companyId']);
        $directors = $this->leave->directors($viewer['companyId']);

        return static function (object $person) use ($viewer, $officers, $directors): bool {
            $others = array_diff($officers, [$person->customer_account_id]);

            return in_array($viewer['accountId'], $others !== [] ? $others : array_diff($directors, [$person->customer_account_id]), true);
        };
    }

    public function hasDirector(string $companyId): bool
    {
        return $this->leave->directors($companyId) !== [];
    }

    /**
     * Accounts that answer for this person.
     *
     * @param  object  $person  a row of company_people
     * @return list<string>
     */
    public function managers(object $person): array
    {
        return $this->managersOf((string) $person->company_id, [$person])[(string) $person->id];
    }

    /**
     * The first that exists, without the person themselves: the Site Manager of their project, the manager HR chose, a
     * director. Read once for a whole list of people.
     *
     * @param  iterable<object>  $people  rows of company_people, all of this company
     * @return array<string,list<string>> person id => accounts
     */
    public function managersOf(string $companyId, iterable $people): array
    {
        $people = [...$people];
        $bySite = $this->siteManagers($companyId, array_values(array_unique(array_filter(array_map(static fn (object $person): ?string => $person->project_id, $people)))));
        $chosen = $this->chosen($companyId, array_map(static fn (object $person): string => (string) $person->id, $people));
        $directors = $this->leave->directors($companyId);
        $managers = [];
        foreach ($people as $person) {
            $managers[(string) $person->id] = [];
            foreach ([$bySite[$person->project_id ?? ''] ?? [], $chosen[$person->id] ?? [], $directors] as $accounts) {
                $others = array_values(array_filter($accounts, static fn (string $id): bool => $id !== $person->customer_account_id));
                if ($others !== []) {
                    $managers[(string) $person->id] = $others;
                    break;
                }
            }
        }

        return $managers;
    }

    /**
     * People this reader arranges overtime for.
     *
     * @param  array{accountId:string,companyId:string}  $viewer
     * @return list<object> rows of company_people
     */
    public function team(array $viewer): array
    {
        $people = $this->current($viewer['companyId'])->orderByRaw('COALESCE(name_en, name_ar)')->orderBy('id')->limit(2000)->get()->all();
        $managers = $this->managersOf($viewer['companyId'], $people);

        return array_values(array_filter($people, static fn (object $person): bool => in_array($viewer['accountId'], $managers[(string) $person->id], true)));
    }

    private function current(string $companyId): Builder
    {
        $today = $this->people->today()->toDateString();

        return DB::table('company_people')->where('company_id', $companyId)->where(fn (Builder $query) => $query->whereNull('left_on')->orWhere('left_on', '>=', $today));
    }

    /**
     * @param  list<string>  $projects
     * @return array<string,list<string>> project id => accounts
     */
    private function siteManagers(string $companyId, array $projects): array
    {
        $now = now();
        $managers = [];
        foreach ($projects === [] ? [] : DB::table('scoped_access_grants as held')->join('customer_accounts as account', 'account.id', '=', 'held.customer_account_id')
            ->where('account.company_id', $companyId)->where('account.status', 'active')->where('held.company_id', $companyId)
            ->whereIn('held.role_id', CompanyPeopleAccess::CLOSING_ROLES)->whereIn('held.scope_project_id', $projects)
            ->where('held.status', 'active')->whereNull('held.revoked_at')->where('held.effective_from', '<=', $now)->where('held.effective_until', '>', $now)
            ->distinct()->orderBy('account.id')->get(['account.id', 'held.scope_project_id']) as $row) {
            $managers[(string) $row->scope_project_id][] = (string) $row->id;
        }

        return $managers;
    }

    /**
     * The manager HR chose, when that person still works here and can still sign in.
     *
     * @param  list<string>  $personIds
     * @return array<string,list<string>> person id => accounts
     */
    private function chosen(string $companyId, array $personIds): array
    {
        $today = $this->people->today()->toDateString();

        return DB::table('company_leave_managers as choice')->join('company_people as manager', 'manager.id', '=', 'choice.manager_person_id')
            ->join('customer_accounts as account', 'account.id', '=', 'manager.customer_account_id')
            ->where('choice.company_id', $companyId)->whereIn('choice.person_id', $personIds)->where('account.status', 'active')->where('account.company_id', $companyId)
            ->where(fn (Builder $query) => $query->whereNull('manager.left_on')->orWhere('manager.left_on', '>=', $today))
            ->get(['choice.person_id', 'account.id'])->mapWithKeys(static fn (object $row): array => [(string) $row->person_id => [(string) $row->id]])->all();
    }
}
