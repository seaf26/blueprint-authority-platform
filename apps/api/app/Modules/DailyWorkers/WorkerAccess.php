<?php

namespace App\Modules\DailyWorkers;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who does what with a contractor's daily-paid workers (spec 373). Everything is about the reader's own company. The
 * Site Engineer ticks, the Site Manager approves, the Director approves day rates, and the HR Officer has every site.
 * Being the company administrator opens nothing.
 */
final readonly class WorkerAccess
{
    /** In an address: every site the reader has, together. */
    public const ALL = 'all';

    private const TICKING = ['contractor-site-engineer'];

    private const APPROVING = ['contractor-site-manager'];

    private const DIRECTING = ['contractor-director'];

    public function __construct(private CompanyPeopleAccess $people) {}

    /**
     * Null when HR is off, for a company that is not a contractor, and for a person with no part in it.
     *
     * @return array{accountId:string,companyId:string,isHr:bool,isDirector:bool,ticks:list<string>,manages:list<string>,directs:list<string>}|null
     */
    public function viewer(User $user): ?array
    {
        $member = $this->people->member($user);
        if ($member === null || ! $member['enabled']
            || ! DB::table('companies')->where('id', $member['companyId'])->whereJsonContains('company_types', 'Contractor')->exists()) {
            return null;
        }

        return $this->viewerFor($member['accountId'], $member['companyId'], $member['canManage']);
    }

    /** @return array{accountId:string,companyId:string,isHr:bool,isDirector:bool,ticks:list<string>,manages:list<string>,directs:list<string>}|null */
    public function viewerFor(string $accountId, string $companyId, bool $isHr): ?array
    {
        $directs = $this->people->roleProjects($accountId, $companyId, self::DIRECTING);
        $viewer = [
            'accountId' => $accountId, 'companyId' => $companyId, 'isHr' => $isHr,
            'isDirector' => $directs !== [] || $this->isDirector($accountId, $companyId),
            'ticks' => $this->people->roleProjects($accountId, $companyId, self::TICKING),
            'manages' => $this->people->roleProjects($accountId, $companyId, self::APPROVING),
            // A director may also hold tenders the company did not win: only its own sites count.
            'directs' => $directs === [] ? [] : array_values(array_intersect($directs, $this->companySites($companyId))),
        ];

        return $isHr || $viewer['isDirector'] || $viewer['ticks'] !== [] || $viewer['manages'] !== [] ? $viewer : null;
    }

    /** @param array{companyId:string,isHr:bool,ticks:list<string>,manages:list<string>,directs:list<string>} $viewer */
    public function mayRead(array $viewer, string $place): bool
    {
        return in_array($place, [...$viewer['ticks'], ...$viewer['manages'], ...$viewer['directs']], true)
            || ($viewer['isHr'] && in_array($place, $this->companySites($viewer['companyId']), true));
    }

    /** @param array{ticks:list<string>} $viewer */
    public function mayTick(array $viewer, string $place): bool
    {
        return in_array($place, $viewer['ticks'], true);
    }

    /** The caller has already checked that the place may be read. @param array{isHr:bool,manages:list<string>} $viewer */
    public function mayApprove(array $viewer, string $place): bool
    {
        return $viewer['isHr'] || in_array($place, $viewer['manages'], true);
    }

    /** Whoever keeps the list of the site. @param array{isHr:bool,ticks:list<string>,manages:list<string>} $viewer */
    public function mayList(array $viewer, string $place): bool
    {
        return $this->mayApprove($viewer, $place) || $this->mayTick($viewer, $place);
    }

    /** Rates and amounts. A Site Engineer never. @param array{isHr:bool,manages:list<string>,directs:list<string>} $viewer */
    public function seesWages(array $viewer, string $place): bool
    {
        return $viewer['isHr'] || in_array($place, $viewer['manages'], true) || in_array($place, $viewer['directs'], true);
    }

    /** The page of day rates. @param array{isHr:bool,isDirector:bool,manages:list<string>} $viewer */
    public function seesRates(array $viewer): bool
    {
        return $viewer['isHr'] || $viewer['isDirector'] || $viewer['manages'] !== [];
    }

    /**
     * The sites this person has.
     *
     * @param  array{companyId:string,isHr:bool,ticks:list<string>,manages:list<string>,directs:list<string>}  $viewer
     * @return list<array{id:string,label:string}>
     */
    public function places(array $viewer): array
    {
        $ids = [...$viewer['ticks'], ...$viewer['manages'], ...$viewer['directs'], ...($viewer['isHr'] ? $this->companySites($viewer['companyId']) : [])];

        return DB::table('projects')->whereIn('id', array_values(array_unique($ids)))->orderBy('label')->limit(500)->get(['id', 'label'])
            ->map(static fn (object $project): array => ['id' => (string) $project->id, 'label' => (string) $project->label])->all();
    }

    /**
     * Projects the company builds now, and those that already have a day sheet or a list.
     *
     * @return list<string>
     */
    private function companySites(string $companyId): array
    {
        return DB::table('contracts')->where('awarded_company_id', $companyId)->where('state', 'Active')->select('project_id')
            ->union(DB::table('company_worker_days')->where('company_id', $companyId)->select('project_id'))
            ->union(DB::table('company_worker_sites')->where('company_id', $companyId)->select('project_id'))
            ->pluck('project_id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    private function isDirector(string $accountId, string $companyId): bool
    {
        $now = now();

        return DB::table('scoped_access_grants')->where('customer_account_id', $accountId)->where('company_id', $companyId)
            ->whereIn('role_id', self::DIRECTING)->where('status', 'active')->whereNull('revoked_at')
            ->where(fn (Builder $query) => $query->where('effective_from', '<=', $now)->where('effective_until', '>', $now))->exists();
    }
}
