<?php

namespace App\Modules\Site\Itp;

use Illuminate\Support\Carbon;

/**
 * How many checks one ITP line needs so far, and whether they were done (spec 341). Information only: nothing is
 * blocked by the result.
 *  - once: one check, due from the first work recorded on the line's scope;
 *  - eachPour: one check per casting report on the scope, due on the pour date;
 *  - perVolume N: one check for every N m³ poured or part of it ("per 50 m³ or part thereof"), due on the pour that
 *    started each new N m³;
 *  - everyDays N: one check every N days from the first work on the scope up to today.
 * A missing check is "overdue" only when the line has dueWithinDays and that many days have passed since it fell due.
 */
final class SiteItpRequirement
{
    /**
     * @param  array<string,mixed>  $line  a line from SiteItpLines::normalize
     * @param  list<array{date:string,volume:float}>  $pours  casting reports on the scope, by date
     * @return array{required:int,done:int,pending:int,status:string,overdue:bool,dueDate:string|null,poured:float,pours:int}
     */
    public static function evaluate(array $line, int $done, int $pending, array $pours, ?string $firstActivity, string $today): array
    {
        usort($pours, static fn (array $a, array $b): int => strcmp($a['date'], $b['date']));
        $triggers = self::triggers($line, $pours, $firstActivity, $today);
        $required = count($triggers);
        $status = $done >= $required ? ($required === 0 && $done === 0 ? 'notStarted' : 'done') : 'missing';
        $dueDate = null;
        if ($status === 'missing' && $line['dueWithinDays'] !== null) {
            $dueDate = Carbon::parse($triggers[$done])->addDays((int) $line['dueWithinDays'])->toDateString();
        }
        $poured = 0.0;
        foreach ($pours as $pour) {
            $poured += max(0.0, $pour['volume']);
        }

        return [
            'required' => $required, 'done' => $done, 'pending' => $pending, 'status' => $status,
            'overdue' => $dueDate !== null && $dueDate < $today, 'dueDate' => $dueDate,
            'poured' => round($poured, 2), 'pours' => count($pours),
        ];
    }

    /**
     * The date each required check fell due, oldest first.
     *
     * @param  array<string,mixed>  $line
     * @param  list<array{date:string,volume:float}>  $pours
     * @return list<string>
     */
    private static function triggers(array $line, array $pours, ?string $firstActivity, string $today): array
    {
        switch ($line['frequency']) {
            case 'once':
                return $firstActivity === null ? [] : [$firstActivity];
            case 'eachPour':
                return array_map(static fn (array $pour): string => $pour['date'], $pours);
            case 'perVolume':
                $every = (float) $line['every'];
                $dates = [];
                $total = 0.0;
                foreach ($pours as $pour) {
                    $before = self::blocks($total, $every);
                    $total += max(0.0, $pour['volume']);
                    for ($i = $before; $i < self::blocks($total, $every); $i++) {
                        $dates[] = $pour['date'];
                    }
                }

                return $dates;
            case 'everyDays':
                if ($firstActivity === null || $firstActivity > $today) {
                    return [];
                }
                $every = (int) $line['every'];
                $dates = [];
                for ($day = Carbon::parse($firstActivity); $day->toDateString() <= $today && count($dates) < 2000; $day->addDays($every)) {
                    $dates[] = $day->toDateString();
                }

                return $dates;
            default:
                return [];
        }
    }

    /** How many N m³ blocks (or part of one) a total volume has started. */
    private static function blocks(float $total, float $every): int
    {
        return $total <= 0 ? 0 : (int) ceil(round($total / $every, 6));
    }
}
