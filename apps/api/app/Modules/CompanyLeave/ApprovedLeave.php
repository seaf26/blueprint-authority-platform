<?php

namespace App\Modules\CompanyLeave;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/** Approved leave as attendance (spec 371) needs it: who is away on a day. No type, no reason, no access decision. */
final readonly class ApprovedLeave
{
    /**
     * @param  list<string>  $personIds
     * @return list<string> those of them on approved leave that day
     */
    public function on(string $companyId, string $day, array $personIds): array
    {
        return $personIds === [] ? [] : $this->between($companyId, $day, $day)->whereIn('person_id', $personIds)
            ->distinct()->pluck('person_id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    /** @return list<array{first:string,last:string}> */
    public function periods(string $companyId, string $personId, string $first, string $last): array
    {
        return $this->between($companyId, $first, $last)->where('person_id', $personId)->orderBy('first_day')->get(['first_day', 'last_day'])
            ->map(static fn (object $leave): array => ['first' => (string) $leave->first_day, 'last' => (string) $leave->last_day])->values()->all();
    }

    private function between(string $companyId, string $first, string $last): Builder
    {
        return DB::table('company_leave_requests')->where('company_id', $companyId)->where('state', 'approved')
            ->where('first_day', '<=', $last)->where('last_day', '>=', $first);
    }
}
