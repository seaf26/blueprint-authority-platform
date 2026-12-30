<?php

namespace App\Modules\CompanyLeave;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who answers and who reads leave (spec 377). Everything is about the reader's own company, and nobody ever answers for
 * themselves. Being the company administrator opens nothing.
 */
final readonly class LeaveAccess
{
    /** Who confirms leave types, and answers when nobody nearer to the person can. */
    private const DIRECTING = ['contractor-director', 'consultant-project-director', 'design-project-director', 'owner-ceo'];

    public function __construct(private CompanyPeopleAccess $people) {}

    /**
     * Null when HR is off, and for a person with no part in it.
     *
     * @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool}|null
     */
    public function viewer(User $user): ?array
    {
        $member = $this->people->member($user);
        if ($member === null || ! $member['enabled']) {
            return null;
        }
        $viewer = $this->viewerFor($member['accountId'], $member['companyId'], $member['personId'], $member['canManage']);

        return $viewer['isHr'] || $viewer['isDirector'] || $viewer['personId'] !== null
            || $this->people->roleProjects($member['accountId'], $member['companyId'], CompanyPeopleAccess::CLOSING_ROLES) !== [] ? $viewer : null;
    }

    /** @return array{accountId:string,companyId:string,personId:?string,isHr:bool,isDirector:bool} */
    public function viewerFor(string $accountId, string $companyId, ?string $personId, bool $isHr): array
    {
        return [
            'accountId' => $accountId, 'companyId' => $companyId, 'personId' => $personId, 'isHr' => $isHr,
            'isDirector' => in_array($accountId, $this->directors($companyId), true),
        ];
    }

    /**
     * Accounts that may agree to this person's leave: the manager HR chose, else the Site Manager of the project, else a
     * director, else an HR Officer. The person, and whoever wrote the request for them, are left out before the next step
     * is tried.
     *
     * @param  object  $person  a row of company_people
     * @return list<string>
     */
    public function managers(object $person, ?string $enteredBy = null): array
    {
        $companyId = (string) $person->company_id;
        $steps = [
            fn (): array => $this->chosen($person),
            fn (): array => $person->project_id === null ? [] : $this->holders($companyId, CompanyPeopleAccess::CLOSING_ROLES, (string) $person->project_id),
            fn (): array => $this->directors($companyId),
            fn (): array => $this->hrOfficers($companyId),
        ];
        foreach ($steps as $step) {
            $accounts = $this->without($this->without($step(), $person->customer_account_id), $enteredBy);
            if ($accounts !== []) {
                return $accounts;
            }
        }

        return [];
    }

    /**
     * Accounts that confirm this person's days: HR Officers; for the only HR Officer, a director.
     *
     * @param  object  $person  a row of company_people
     * @return list<string>
     */
    public function confirmers(object $person): array
    {
        $officers = $this->without($this->hrOfficers((string) $person->company_id), $person->customer_account_id);

        return $officers !== [] ? $officers : $this->without($this->directors((string) $person->company_id), $person->customer_account_id);
    }

    /**
     * People whose days this reader looks after: everyone but themselves for HR, the only HR Officer for a director.
     *
     * @param  array{accountId:string,companyId:string,isHr:bool,isDirector:bool}  $viewer
     */
    public function mayHandle(array $viewer, object $person): bool
    {
        return ($viewer['isHr'] || $viewer['isDirector']) && in_array($viewer['accountId'], $this->confirmers($person), true);
    }

    /**
     * Whether some people's days are this reader's work at all.
     *
     * @param  array{accountId:string,companyId:string,isHr:bool,isDirector:bool}  $viewer
     */
    public function handlesDays(array $viewer): bool
    {
        if ($viewer['isHr']) {
            return true;
        }

        return $viewer['isDirector'] && count($this->hrOfficers($viewer['companyId'])) === 1;
    }

    /** @return list<string> */
    public function hrOfficers(string $companyId): array
    {
        return $this->holders($companyId, [CompanyPeopleAccess::ROLE]);
    }

    /** @return list<string> */
    public function directors(string $companyId): array
    {
        return $this->holders($companyId, self::DIRECTING);
    }

    /** @return list<string> the manager HR chose, when that person still works here and can still sign in */
    private function chosen(object $person): array
    {
        $today = $this->people->today()->toDateString();

        return $this->texts(DB::table('company_leave_managers as choice')->join('company_people as manager', 'manager.id', '=', 'choice.manager_person_id')
            ->join('customer_accounts as account', 'account.id', '=', 'manager.customer_account_id')
            ->where('choice.person_id', $person->id)->where('account.status', 'active')->where('account.company_id', $person->company_id)
            ->where(fn (Builder $query) => $query->whereNull('manager.left_on')->orWhere('manager.left_on', '>=', $today))->pluck('account.id')->all());
    }

    /**
     * @param  list<string>  $roles
     * @return list<string>
     */
    private function holders(string $companyId, array $roles, ?string $projectId = null): array
    {
        $now = now();

        return $this->texts(DB::table('scoped_access_grants as held')->join('customer_accounts as account', 'account.id', '=', 'held.customer_account_id')
            ->where('account.company_id', $companyId)->where('account.status', 'active')->where('held.company_id', $companyId)->whereIn('held.role_id', $roles)
            ->when($projectId !== null, static fn (Builder $query) => $query->where('held.scope_project_id', $projectId))
            ->where('held.status', 'active')->whereNull('held.revoked_at')->where('held.effective_from', '<=', $now)->where('held.effective_until', '>', $now)
            ->distinct()->pluck('account.id')->all());
    }

    /**
     * @param  list<string>  $accounts
     * @return list<string>
     */
    private function without(array $accounts, ?string $accountId): array
    {
        return array_values(array_filter($accounts, static fn (string $id): bool => $id !== $accountId));
    }

    /**
     * @param  array<mixed>  $ids
     * @return list<string>
     */
    private function texts(array $ids): array
    {
        return array_map(static fn (mixed $id): string => (string) $id, array_values($ids));
    }
}
