<?php

namespace App\Modules\Contracts\Services;

use InvalidArgumentException;

/** Validates submitted schedule facts without interpreting or calculating their commercial meaning. */
final class ContractProgrammeActivitySet
{
    private const MAX_ACTIVITIES = 5000;

    /** @param list<array<string,mixed>> $activities
     * @return list<array{activity_id:string,discipline:string,planned_start:string,planned_end:string,duration_days:int|null,calendar_ref:string|null,predecessors:list<string>,resources:list<string>,milestone_ref:string|null,critical_path:bool,cash_flow:list<array{period:string,amount_minor:int,currency:string}>}>
     */
    public static function normalize(array $activities): array
    {
        if ($activities === [] || count($activities) > self::MAX_ACTIVITIES) {
            throw new InvalidArgumentException('Programme must contain between one and 5000 activities.');
        }

        $normalized = [];
        $ids = [];
        foreach ($activities as $activity) {
            if (array_diff(array_keys($activity), [
                'activity_id', 'discipline', 'planned_start', 'planned_end', 'duration_days',
                'calendar_ref', 'predecessors', 'resources', 'milestone_ref', 'critical_path', 'cash_flow',
            ]) !== []) {
                throw new InvalidArgumentException('Programme activity has an unknown or invalid shape.');
            }

            $id = self::text($activity['activity_id'] ?? null, 1, 120, 'activity_id');
            if (isset($ids[$id])) {
                throw new InvalidArgumentException('Programme activity identifiers must be unique.');
            }
            $ids[$id] = true;
            $discipline = self::text($activity['discipline'] ?? null, 1, 120, 'discipline');
            $start = self::date($activity['planned_start'] ?? null, 'planned_start');
            $end = self::date($activity['planned_end'] ?? null, 'planned_end');
            if ($end < $start) {
                throw new InvalidArgumentException('Programme activity end date must not precede its start date.');
            }
            $duration = $activity['duration_days'] ?? null;
            if ($duration !== null && (! is_int($duration) || $duration < 1 || $duration > 36500)) {
                throw new InvalidArgumentException('Programme activity duration must be unset or a positive supplied day count.');
            }
            $calendar = $activity['calendar_ref'] ?? null;
            if ($calendar !== null) {
                $calendar = self::text($calendar, 1, 120, 'calendar_ref');
            }
            $predecessors = self::stringList($activity['predecessors'] ?? [], 'predecessors', 5000);
            $resources = self::stringList($activity['resources'] ?? [], 'resources', 100);
            $milestone = $activity['milestone_ref'] ?? null;
            if ($milestone !== null) {
                $milestone = self::text($milestone, 1, 200, 'milestone_ref');
            }
            $criticalPath = $activity['critical_path'] ?? false;
            if (! is_bool($criticalPath)) {
                throw new InvalidArgumentException('critical_path must be a boolean supplied by the programme.');
            }
            $cashFlow = self::cashFlow($activity['cash_flow'] ?? []);

            $normalized[] = [
                'activity_id' => $id,
                'discipline' => $discipline,
                'planned_start' => $start,
                'planned_end' => $end,
                'duration_days' => $duration,
                'calendar_ref' => $calendar,
                'predecessors' => $predecessors,
                'resources' => $resources,
                'milestone_ref' => $milestone,
                'critical_path' => $criticalPath,
                'cash_flow' => $cashFlow,
            ];
        }

        self::validatePredecessors($normalized, $ids);

        return $normalized;
    }

    private static function text(mixed $value, int $min, int $max, string $field): string
    {
        if (! is_string($value)) {
            throw new InvalidArgumentException("Programme {$field} must be text.");
        }
        $value = trim($value);
        if (mb_strlen($value) < $min || mb_strlen($value) > $max) {
            throw new InvalidArgumentException("Programme {$field} has an invalid length.");
        }

        return $value;
    }

    private static function date(mixed $value, string $field): string
    {
        if (! is_string($value) || ! preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            throw new InvalidArgumentException("Programme {$field} must use YYYY-MM-DD.");
        }
        [$year, $month, $day] = array_map('intval', explode('-', $value));
        if (! checkdate($month, $day, $year)) {
            throw new InvalidArgumentException("Programme {$field} is not a calendar date.");
        }

        return $value;
    }

    /** @return list<string> */
    private static function stringList(mixed $value, string $field, int $maximum): array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > $maximum) {
            throw new InvalidArgumentException("Programme {$field} must be a bounded list.");
        }
        $items = [];
        foreach ($value as $item) {
            $items[] = self::text($item, 1, 200, $field);
        }
        if (count(array_unique($items)) !== count($items)) {
            throw new InvalidArgumentException("Programme {$field} cannot contain duplicates.");
        }

        return $items;
    }

    /** @return list<array{period:string,amount_minor:int,currency:string}> */
    private static function cashFlow(mixed $value): array
    {
        if (! is_array($value) || ! array_is_list($value) || count($value) > 1200) {
            throw new InvalidArgumentException('Programme cash_flow must be a bounded list.');
        }
        $items = [];
        $periods = [];
        foreach ($value as $item) {
            if (! is_array($item) || array_diff(array_keys($item), ['period', 'amount_minor', 'currency']) !== []) {
                throw new InvalidArgumentException('Programme cash-flow entry has an invalid shape.');
            }
            $period = self::date($item['period'] ?? null, 'cash_flow period');
            $amount = $item['amount_minor'] ?? null;
            $currency = $item['currency'] ?? null;
            if (! is_int($amount) || $amount < 0 || $amount > 9_000_000_000_000_000
                || ! is_string($currency) || ! preg_match('/^[A-Z]{3}$/', $currency)) {
                throw new InvalidArgumentException('Programme cash-flow values must be supplied minor units and an ISO currency code.');
            }
            if (isset($periods[$period])) {
                throw new InvalidArgumentException('Programme cash-flow periods must be unique.');
            }
            $periods[$period] = true;
            $items[] = ['period' => $period, 'amount_minor' => $amount, 'currency' => $currency];
        }

        return $items;
    }

    /** @param list<array{activity_id:string,predecessors:list<string>}> $activities
     * @param  array<string,true>  $ids
     */
    private static function validatePredecessors(array $activities, array $ids): void
    {
        $pending = [];
        $dependents = [];
        foreach ($activities as $activity) {
            $id = $activity['activity_id'];
            $pending[$id] = count($activity['predecessors']);
            foreach ($activity['predecessors'] as $predecessor) {
                if (! isset($ids[$predecessor]) || $predecessor === $id) {
                    throw new InvalidArgumentException('Each programme predecessor must reference a different activity in this version.');
                }
                $dependents[$predecessor][] = $id;
            }
        }
        $ready = [];
        foreach ($pending as $id => $count) {
            if ($count === 0) {
                $ready[] = $id;
            }
        }
        $visited = 0;
        for ($index = 0; isset($ready[$index]); $index++) {
            $visited++;
            foreach ($dependents[$ready[$index]] ?? [] as $dependent) {
                $pending[$dependent]--;
                if ($pending[$dependent] === 0) {
                    $ready[] = $dependent;
                }
            }
        }
        if ($visited !== count($pending)) {
            throw new InvalidArgumentException('Programme activity predecessors cannot contain a cycle.');
        }
    }
}
