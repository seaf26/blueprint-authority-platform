<?php

namespace App\Modules\CompanyOvertime;

use Illuminate\Support\Facades\DB;

/** Agreed overtime as attendance (spec 371) needs it: whose leaving time matters on a day. No reason, no access decision. */
final readonly class AgreedOvertime
{
    /**
     * @param  list<string>  $personIds
     * @return array<string,list<array{kind:string,from:string,to:string}>> person id => that day's agreed hours
     */
    public function on(string $companyId, string $day, array $personIds): array
    {
        $agreed = [];
        foreach ($personIds === [] ? [] : DB::table('company_overtime_requests')->where('company_id', $companyId)->where('day', $day)->where('state', 'agreed')
            ->whereIn('person_id', $personIds)->orderBy('from_time')->get(['person_id', 'kind', 'from_time', 'to_time']) as $row) {
            $agreed[(string) $row->person_id][] = ['kind' => (string) $row->kind, 'from' => (string) $row->from_time, 'to' => (string) $row->to_time];
        }

        return $agreed;
    }
}
