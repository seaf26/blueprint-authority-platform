<?php

namespace App\Modules\Equipment;

use Carbon\CarbonImmutable;

/** Checks for what people type about a machine or one of its papers (spec 367). Null means "not allowed". */
final class EquipmentValues
{
    /** The company's day, for "is this paper still valid": the app serves Egypt and a machine is not tied to one project. */
    public const TIME_ZONE = 'Africa/Cairo';

    public const OWNERSHIP = ['owned', 'rented'];

    public const STATUSES = ['working', 'stopped', 'free'];

    public const PAPER_TYPES = ['machine-licence', 'inspection', 'insurance', 'operator-licence', 'other'];

    /** Insurance can show the machine's value or the rental company, so it never goes to the Resident Engineer. */
    public const SHAREABLE_TYPES = ['machine-licence', 'inspection', 'operator-licence', 'other'];

    public const MEDIA_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];

    /** Photos of an arrival or a return: the site takes them with the phone. */
    public const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

    private const LONGEST_BOOKING_DAYS = 730;

    private const MAX_ENTRIES = 60;

    private const BOOKING_KEYS = ['contractId', 'fromOn', 'machineId', 'purpose', 'untilOn', 'wanted'];

    private const ENTRY_KEYS = ['fuelLitres', 'idleHours', 'machineId', 'note', 'operatorName', 'operatorPersonId', 'workedHours'];

    /** Spec 376: what the manager chooses for a machine that has stopped. */
    public const CHOICES = ['repair', 'swap', 'rental-company'];

    public const LONGEST_SERVICE_DAYS = 30;

    private const REPORT_KEYS = ['contract_id', 'id', 'machine_id', 'note', 'saved_at'];

    private const RECORD_KEYS = ['done_by', 'done_on', 'hour_meter', 'parts_note', 'record_version', 'service_id', 'work'];

    private const MACHINE_KEYS = ['code', 'contractId', 'name', 'onList', 'ownership', 'placeNote', 'rentEndsOn', 'rentedFrom', 'status'];

    private const PAPER_KEYS = ['holderName', 'mustHave', 'title', 'type', 'validUntil'];

    /** @return array<string,mixed>|null database columns */
    public static function machine(mixed $input): ?array
    {
        if (! self::hasKeys($input, self::MACHINE_KEYS)) {
            return null;
        }
        $code = self::text($input['code'], 40);
        $name = self::text($input['name'], 120);
        $rentedFrom = self::text($input['rentedFrom'], 160);
        $placeNote = self::text($input['placeNote'], 160);
        $rented = $input['ownership'] === 'rented';
        if (! is_string($code) || ! is_string($name) || $rentedFrom === false || $placeNote === false
            || ! in_array($input['ownership'], self::OWNERSHIP, true) || ! in_array($input['status'], self::STATUSES, true)
            || ! is_bool($input['onList'])
            || ($input['contractId'] !== null && ! self::isUuid($input['contractId']))
            || ($input['rentEndsOn'] !== null && ! self::isDate($input['rentEndsOn']))) {
            return null;
        }

        return [
            'code' => $code, 'name' => $name, 'ownership' => $input['ownership'],
            // An owned machine has no rental company or rent end date, whatever the form still held.
            'rented_from' => $rented ? $rentedFrom : null, 'rent_ends_on' => $rented ? $input['rentEndsOn'] : null,
            'contract_id' => $input['contractId'], 'place_note' => $placeNote, 'status' => $input['status'], 'on_list' => $input['onList'],
        ];
    }

    /** @return array{paper_type:string,title:?string,holder_name:?string,valid_until:string,must_have:bool}|null database columns */
    public static function paper(mixed $input): ?array
    {
        if (! self::hasKeys($input, self::PAPER_KEYS)) {
            return null;
        }
        $type = $input['type'];
        $title = self::text($input['title'], 120);
        $holder = self::text($input['holderName'], 120);
        if (! in_array($type, self::PAPER_TYPES, true) || $title === false || $holder === false
            || ! self::isDate($input['validUntil']) || ! is_bool($input['mustHave'])
            // "Other" needs a name, and an operator's licence needs the operator's name.
            || ($type === 'other' && $title === null) || ($type === 'operator-licence' && $holder === null)) {
            return null;
        }

        return [
            'paper_type' => $type, 'title' => $type === 'other' ? $title : null,
            'holder_name' => $type === 'operator-licence' ? $holder : null,
            'valid_until' => $input['validUntil'], 'must_have' => $input['mustHave'],
        ];
    }

    /** @return array{contract_id:string,machine_id:?string,wanted:string,purpose:?string,from_on:string,until_on:string}|null database columns */
    public static function booking(mixed $input, string $today): ?array
    {
        if (! self::hasKeys($input, self::BOOKING_KEYS)) {
            return null;
        }
        $wanted = self::text($input['wanted'], 120);
        $purpose = self::text($input['purpose'], 200);
        if (! self::isUuid($input['contractId']) || ($input['machineId'] !== null && ! self::isUuid($input['machineId']))
            || ! is_string($wanted) || $purpose === false || ! self::areDates($input['fromOn'], $input['untilOn'], $today)) {
            return null;
        }

        return [
            'contract_id' => $input['contractId'], 'machine_id' => $input['machineId'], 'wanted' => $wanted, 'purpose' => $purpose,
            'from_on' => $input['fromOn'], 'until_on' => $input['untilOn'],
        ];
    }

    /** A booking runs from one day to the same or a later one, and is not already over. */
    public static function areDates(mixed $from, mixed $until, string $today): bool
    {
        return self::isDate($from) && self::isDate($until) && $from <= $until && $until >= $today
            && self::daysLeft($until, $from) <= self::LONGEST_BOOKING_DAYS;
    }

    /** A refusal must say why. */
    public static function reason(mixed $value): ?string
    {
        $reason = self::text($value, 300);

        return is_string($reason) ? $reason : null;
    }

    /**
     * What the site wrote when a machine arrived or left: the hour meter ("" when it has none) and a note.
     *
     * @return array{hour_meter:?float,note:?string}|null
     */
    public static function move(mixed $hourMeter, mixed $note): ?array
    {
        $text = self::text($note, 300);
        $meter = $hourMeter ?? '';
        if ($text === false || ! is_string($meter) || preg_match('/^(\d{1,7}(\.\d)?)?$/', $meter) !== 1) {
            return null;
        }

        return ['hour_meter' => $meter === '' ? null : (float) $meter, 'note' => $text];
    }

    /**
     * The machines of one daily report. A machine appears once, and worked and idle hours fit in one day.
     *
     * @return list<array{machine_id:string,worked_hours:float,idle_hours:float,fuel_litres:float,operator_name:?string,operator_person_id:?string,note:?string}>|null
     */
    public static function dayEntries(mixed $input): ?array
    {
        if (! is_array($input) || ! array_is_list($input) || count($input) > self::MAX_ENTRIES) {
            return null;
        }
        $entries = [];
        foreach ($input as $row) {
            if (! self::hasKeys($row, self::ENTRY_KEYS)) {
                return null;
            }
            $worked = self::number($row['workedHours'], 24);
            $idle = self::number($row['idleHours'], 24);
            $fuel = self::number($row['fuelLitres'], 20000);
            $operator = self::text($row['operatorName'], 160);
            $note = self::text($row['note'], 300);
            if (! self::isUuid($row['machineId']) || isset($entries[$row['machineId']]) || $worked === null || $idle === null || $fuel === null
                || $worked + $idle > 24 || $operator === false || $note === false
                || ($row['operatorPersonId'] !== null && ! self::isUuid($row['operatorPersonId']))) {
                return null;
            }
            $entries[$row['machineId']] = [
                'machine_id' => $row['machineId'], 'worked_hours' => round($worked, 2), 'idle_hours' => round($idle, 2), 'fuel_litres' => round($fuel, 1),
                'operator_name' => $operator, 'operator_person_id' => $operator === null ? null : $row['operatorPersonId'], 'note' => $note,
            ];
        }

        return array_values($entries);
    }

    /**
     * A report that a machine has stopped, as form fields: "" means nothing was given.
     *
     * @return array{id:string,machine_id:string,contract_id:?string,note:?string,saved_at:?CarbonImmutable}|null
     */
    public static function breakdownReport(mixed $input): ?array
    {
        if (! self::hasKeys($input, self::REPORT_KEYS)) {
            return null;
        }
        $note = self::text($input['note'], 500);
        $contractId = ($input['contract_id'] ?? '') === '' ? null : $input['contract_id'];
        $savedAt = ($input['saved_at'] ?? '') === '' ? null : self::moment($input['saved_at']);
        if (! self::isUuid($input['id']) || ! self::isUuid($input['machine_id']) || $note === false || ($contractId !== null && ! self::isUuid($contractId))) {
            return null;
        }

        return [
            'id' => $input['id'], 'machine_id' => $input['machine_id'], 'contract_id' => $contractId, 'note' => $note,
            // A phone whose clock is ahead says nothing useful about when it was saved.
            'saved_at' => $savedAt === null || $savedAt->isFuture() ? null : $savedAt,
        ];
    }

    /** @return array{choice:string,note:?string,part_note:?string,stopped_at:?CarbonImmutable}|null */
    public static function breakdownPlan(mixed $input): ?array
    {
        if (! self::hasKeys($input, ['choice', 'note', 'partNote', 'stoppedAt'])) {
            return null;
        }
        $note = self::text($input['note'], 500);
        $part = self::text($input['partNote'], 300);
        $stoppedAt = $input['stoppedAt'] === null ? null : self::localTime($input['stoppedAt']);
        if (! in_array($input['choice'], self::CHOICES, true) || $note === false || $part === false || ($input['stoppedAt'] !== null && $stoppedAt === null)) {
            return null;
        }

        return ['choice' => $input['choice'], 'note' => $note, 'part_note' => $part, 'stopped_at' => $stoppedAt];
    }

    /** @return array{note:?string,fixed_at:?CarbonImmutable}|null fixed_at null: now */
    public static function breakdownFix(mixed $input): ?array
    {
        if (! self::hasKeys($input, ['fixedAt', 'note'])) {
            return null;
        }
        $note = self::text($input['note'], 500);
        $fixedAt = $input['fixedAt'] === null ? null : self::localTime($input['fixedAt']);

        return $note === false || ($input['fixedAt'] !== null && $fixedAt === null) ? null : ['note' => $note, 'fixed_at' => $fixedAt];
    }

    /** @return array{every_hours:?int,every_months:?int,last_service_on:string,last_service_meter:?float}|null database columns */
    public static function servicePlan(mixed $input, string $today): ?array
    {
        if (! self::hasKeys($input, ['everyHours', 'everyMonths', 'lastServiceMeter', 'lastServiceOn'])) {
            return null;
        }
        $hours = $input['everyHours'];
        $months = $input['everyMonths'];
        $meter = $input['lastServiceMeter'] === null ? null : self::meter($input['lastServiceMeter']);
        if (($hours === null && $months === null) || ($hours !== null && (! is_int($hours) || $hours < 1 || $hours > 20000))
            || ($months !== null && (! is_int($months) || $months < 1 || $months > 120))
            || ! self::isDate($input['lastServiceOn']) || $input['lastServiceOn'] > $today || ($input['lastServiceMeter'] !== null && $meter === null)) {
            return null;
        }

        return ['every_hours' => $hours, 'every_months' => $months, 'last_service_on' => $input['lastServiceOn'], 'last_service_meter' => $meter];
    }

    /** @return array{from_on:string,until_on:string,note:?string}|null database columns */
    public static function serviceDays(mixed $input, string $today): ?array
    {
        if (! self::hasKeys($input, ['fromOn', 'note', 'untilOn'])) {
            return null;
        }
        $note = self::text($input['note'], 300);
        if ($note === false || ! self::areDates($input['fromOn'], $input['untilOn'], $today) || $input['fromOn'] < $today
            || self::daysLeft($input['untilOn'], $input['fromOn']) >= self::LONGEST_SERVICE_DAYS) {
            return null;
        }

        return ['from_on' => $input['fromOn'], 'until_on' => $input['untilOn'], 'note' => $note];
    }

    /**
     * What was done at a service, as form fields: "" means nothing was given.
     *
     * @return array{service_id:?string,record_version:int,columns:array{done_on:string,done_by:?string,work:string,parts_note:?string,hour_meter:?float}}|null
     */
    public static function serviceRecord(mixed $input, string $today): ?array
    {
        if (! self::hasKeys($input, self::RECORD_KEYS)) {
            return null;
        }
        $serviceId = ($input['service_id'] ?? '') === '' ? null : $input['service_id'];
        $doneBy = self::text($input['done_by'], 160);
        $work = self::text($input['work'], 1000);
        $parts = self::text($input['parts_note'], 500);
        $meter = ($input['hour_meter'] ?? '') === '' ? null : self::meter($input['hour_meter']);
        if (($serviceId !== null && ! self::isUuid($serviceId)) || $doneBy === false || ! is_string($work) || $parts === false
            || (($input['hour_meter'] ?? '') !== '' && $meter === null) || ! self::isDate($input['done_on']) || $input['done_on'] > $today
            || ! is_string($input['record_version']) || preg_match('/^\d{1,9}$/', $input['record_version']) !== 1) {
            return null;
        }

        return ['service_id' => $serviceId, 'record_version' => (int) $input['record_version'], 'columns' => [
            'done_on' => $input['done_on'], 'done_by' => $doneBy, 'work' => $work, 'parts_note' => $parts, 'hour_meter' => $meter,
        ]];
    }

    /** An hour meter as it is typed: up to seven figures and one decimal. */
    public static function meter(mixed $value): ?float
    {
        return is_string($value) && preg_match('/^\d{1,7}(\.\d)?$/', $value) === 1 ? (float) $value : null;
    }

    /**
     * How many minutes of each day in Egypt lie between two moments.
     *
     * @return array<string,int>
     */
    public static function minutesByDay(CarbonImmutable $from, CarbonImmutable $to): array
    {
        $from = $from->setTimezone(self::TIME_ZONE);
        $to = $to->setTimezone(self::TIME_ZONE);
        $days = [];
        while ($from->lessThan($to)) {
            $next = $from->startOfDay()->addDay()->min($to);
            $days[$from->toDateString()] = (int) round($from->diffInMinutes($next));
            $from = $next;
        }

        return $days;
    }

    public static function isDay(mixed $value): bool
    {
        return self::isDate($value);
    }

    public static function today(?CarbonImmutable $now = null): string
    {
        return ($now ?? CarbonImmutable::now())->setTimezone(self::TIME_ZONE)->toDateString();
    }

    /** Whole days from today to the paper's last day; 0 on the last day, below 0 once it has ended. */
    public static function daysLeft(string $validUntil, string $today): int
    {
        return (int) round((strtotime(substr($validUntil, 0, 10).' UTC') - strtotime($today.' UTC')) / 86400);
    }

    public static function isUuid(mixed $value): bool
    {
        return is_string($value) && preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $value) === 1;
    }

    private static function isDate(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/^(20\d{2})-(\d{2})-(\d{2})$/', $value, $part) !== 1) {
            return false;
        }

        return checkdate((int) $part[2], (int) $part[3], (int) $part[1]);
    }

    /** "2026-12-24T07:30" as typed on a page: the time in Egypt. */
    private static function localTime(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || preg_match('/^(20\d{2}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d$/', $value, $part) !== 1 || ! self::isDate($part[1])) {
            return null;
        }

        return CarbonImmutable::parse($value, self::TIME_ZONE);
    }

    /** The phone's own time, as JavaScript writes it. */
    private static function moment(mixed $value): ?CarbonImmutable
    {
        return is_string($value) && preg_match('/^(20\d{2}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,3})?Z$/', $value, $part) === 1 && self::isDate($part[1])
            ? CarbonImmutable::parse($value)
            : null;
    }

    private static function number(mixed $value, int $max): ?float
    {
        return (is_int($value) || is_float($value)) && $value >= 0 && $value <= $max ? (float) $value : null;
    }

    /** @return string|false|null the tidied text, null when empty, false when it is not text or too long */
    private static function text(mixed $value, int $max): string|false|null
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || preg_match('//u', $value) !== 1) {
            return false;
        }
        $value = trim((string) preg_replace('/\s+/u', ' ', $value));

        return $value === '' ? null : (mb_strlen($value) > $max ? false : $value);
    }

    /**
     * @param  list<string>  $keys  in alphabetical order
     *
     * @phpstan-assert-if-true array<string,mixed> $input
     */
    private static function hasKeys(mixed $input, array $keys): bool
    {
        if (! is_array($input)) {
            return false;
        }
        $given = array_keys($input);
        sort($given);

        return $given === $keys;
    }
}
