<?php

namespace App\Modules\CompanyAttendance;

use App\Models\User;
use App\Modules\CompanyPeople\CompanyPeopleAccess;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Who may read and mark attendance (spec 371). Everything is about the reader's own company: a place is one of the
 * projects its people work at, or the office. The HR Officer has every place; site people have the projects where they
 * hold a site role now.
 */
final readonly class AttendanceAccess
{
    public const OFFICE = 'office';

    public function __construct(private CompanyPeopleAccess $people) {}

    /**
     * Null when HR is off, or when the person has nothing to do with attendance.
     *
     * @return array{accountId:string,companyId:string,personId:?string,isHr:bool,marks:list<string>,closes:list<string>}|null
     */
    public function viewer(User $user): ?array
    {
        $member = $this->people->member($user);
        if ($member === null || ! $member['enabled']) {
            return null;
        }
        $viewer = [
            'accountId' => $member['accountId'], 'companyId' => $member['companyId'], 'personId' => $member['personId'], 'isHr' => $member['canManage'],
            'marks' => $this->people->roleProjects($member['accountId'], $member['companyId'], CompanyPeopleAccess::ROLL_CALL_ROLES),
            'closes' => $this->people->roleProjects($member['accountId'], $member['companyId'], CompanyPeopleAccess::CLOSING_ROLES),
        ];

        return $viewer['isHr'] || $viewer['personId'] !== null || $viewer['marks'] !== [] ? $viewer : null;
    }

    /** @param array{isHr:bool,marks:list<string>} $viewer */
    public function mayMark(array $viewer, string $place): bool
    {
        return $viewer['isHr'] || in_array($place, $viewer['marks'], true);
    }

    /** @param array{isHr:bool,closes:list<string>} $viewer */
    public function mayClose(array $viewer, string $place): bool
    {
        return $viewer['isHr'] || in_array($place, $viewer['closes'], true);
    }

    /**
     * The places this person marks: the office, and projects where the company has people or a day on record.
     *
     * @param  array{companyId:string,isHr:bool,marks:list<string>}  $viewer
     * @return list<array{id:string,label:?string}>
     */
    public function places(array $viewer): array
    {
        $company = $viewer['companyId'];
        $places = [];
        if ($viewer['isHr'] && (DB::table('company_people')->where('company_id', $company)->whereNull('project_id')->exists()
            || DB::table('company_attendance_days')->where('company_id', $company)->where('place_key', self::OFFICE)->exists())) {
            $places[] = ['id' => self::OFFICE, 'label' => null];
        }
        $projects = DB::table('projects')
            ->when(! $viewer['isHr'], fn (Builder $query) => $query->whereIn('id', $viewer['marks']))
            ->when($viewer['isHr'], fn (Builder $query) => $query->where(fn (Builder $used) => $used
                ->whereIn('id', DB::table('company_people')->where('company_id', $company)->whereNotNull('project_id')->select('project_id'))
                ->orWhereIn('id', DB::table('company_attendance_days')->where('company_id', $company)->whereNotNull('project_id')->select('project_id'))))
            ->orderBy('label')->limit(500)->get(['id', 'label']);
        foreach ($projects as $project) {
            $places[] = ['id' => (string) $project->id, 'label' => (string) $project->label];
        }

        return $places;
    }

    /**
     * For a contractor's Site Manager, and HR: people here whose safety paper has ended today (spec 368, decision 5).
     *
     * @param  array{accountId:string,companyId:string,isHr:bool}  $viewer
     * @param  list<string>  $personIds
     * @return list<string>
     */
    public function endedSafety(array $viewer, string $place, array $personIds): array
    {
        if ($personIds === [] || (! $viewer['isHr'] && ! in_array($place, $this->people->siteManagerProjects($viewer['accountId'], $viewer['companyId']), true))) {
            return [];
        }

        return DB::table('company_person_papers')->where('company_id', $viewer['companyId'])->whereIn('person_id', $personIds)
            ->where('state', 'current')->where('is_safety', true)->where('valid_until', '<', $this->people->today()->toDateString())
            ->distinct()->pluck('person_id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }
}
