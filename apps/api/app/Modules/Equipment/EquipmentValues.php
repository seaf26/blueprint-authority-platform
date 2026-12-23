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
