<?php

namespace App\Modules\DailyWorkers;

use App\Modules\CompanyAttendance\AttendanceValues;
use App\Modules\CompanyPeople\PeopleValues;
use Carbon\CarbonImmutable;

/** Checks what was sent about daily-paid workers (spec 373). Each reader answers null when it cannot be accepted. */
final class WorkerValues
{
    /** Common site trades to start with. The company adds its own. */
    public const STARTER_TRADES = [
        'carpenter' => ['نجار مسلح', 'Carpenter'],
        'steel-fixer' => ['حداد مسلح', 'Steel fixer'],
        'mason' => ['بنّاء', 'Mason'],
        'concrete' => ['عامل خرسانة', 'Concrete worker'],
        'plasterer' => ['مبيّض محارة', 'Plasterer'],
        'tiler' => ['مبلّط', 'Tiler'],
        'painter' => ['نقاش', 'Painter'],
        'plumber' => ['سباك', 'Plumber'],
        'electrician' => ['كهربائي', 'Electrician'],
        'welder' => ['لحّام', 'Welder'],
        'scaffolder' => ['فني سقالات', 'Scaffolder'],
        'waterproofing' => ['فني عزل', 'Waterproofing worker'],
        'helper' => ['عامل مساعد', 'Helper'],
        'guard' => ['حارس', 'Guard'],
    ];

    public const MAX_AMOUNT = 1_000_000;

    /** @return array{name:string,tradeId:string,phone:?string,idNumber:?string}|null */
    public static function worker(mixed $value): ?array
    {
        if (! PeopleValues::hasExactly($value, ['idNumber', 'name', 'phone', 'tradeId']) || ! PeopleValues::isUuid($value['tradeId'])) {
            return null;
        }
        $name = self::name($value['name'], 160);
        $phone = self::phone($value['phone']);
        $idNumber = self::idNumber($value['idNumber']);

        return $name === null || $phone === false || $idNumber === false ? null
            : ['name' => $name, 'tradeId' => strtolower($value['tradeId']), 'phone' => $phone, 'idNumber' => $idNumber];
    }

    /** One line of text with something in it; spaces inside are made single, so one name is not two. */
    public static function name(mixed $value, int $limit): ?string
    {
        if (! is_string($value) || mb_strlen($value) > $limit || preg_match('/[\x00-\x1F\x7F]/u', $value) !== 0) {
            return null;
        }
        $value = trim((string) preg_replace('/\s+/u', ' ', $value));

        return mb_strlen($value) < 2 ? null : $value;
    }

    /** Null when empty, false when it cannot be a phone number. */
    public static function phone(mixed $value): string|null|false
    {
        $value = self::plain($value, 30);
        if ($value === null || $value === false) {
            return $value;
        }

        return preg_match('/^\+?\d{6,18}$/', $value) === 1 ? $value : false;
    }

    /**
     * Null when empty, false when it cannot be a number of an identity paper. A national ID or a passport: which paper
     * the law asks for is a question for the adviser, so only the form of the text is checked.
     */
    public static function idNumber(mixed $value): string|null|false
    {
        $value = self::plain($value, 40);
        if ($value === null || $value === false) {
            return $value;
        }
        $value = strtoupper($value);

        return preg_match('/^[A-Z0-9]{5,30}$/', $value) === 1 && preg_match('/\d/', $value) === 1 ? $value : false;
    }

    /** Tells that a number is already on the company's list, without holding it. */
    public static function fingerprint(string $companyId, string $idNumber): string
    {
        return hash_hmac('sha256', 'company-worker|'.$companyId.'|'.$idNumber, (string) config('app.key'));
    }

    /**
     * A day sheet: ticks by worker, and numbers by subcontractor and trade, each with the version last seen (0 for new).
     * With nothing in it, it says that a sheet that was sent back is right as it stands.
     *
     * @return array{ticks:list<array{workerId:string,came:bool,version:int,savedAt:?CarbonImmutable}>,counts:list<array{subcontractorId:string,tradeId:string,headcount:int,version:int,savedAt:?CarbonImmutable}>}|null
     */
    public static function sheet(mixed $ticks, mixed $counts): ?array
    {
        if (! is_array($ticks) || ! array_is_list($ticks) || count($ticks) > 1000 || ! is_array($counts) || ! array_is_list($counts) || count($counts) > 300) {
            return null;
        }
        $cleanTicks = [];
        foreach ($ticks as $tick) {
            if (! PeopleValues::hasExactly($tick, ['came', 'recordVersion', 'savedOnPhoneAt', 'workerId']) || ! PeopleValues::isUuid($tick['workerId'])
                || ! is_bool($tick['came']) || ! self::stamped($tick)) {
                return null;
            }
            $id = strtolower($tick['workerId']);
            if (isset($cleanTicks[$id])) {
                return null;
            }
            $cleanTicks[$id] = ['workerId' => $id, 'came' => $tick['came'], 'version' => $tick['recordVersion'], 'savedAt' => AttendanceValues::phoneMoment($tick['savedOnPhoneAt'])];
        }
        $cleanCounts = [];
        foreach ($counts as $count) {
            if (! PeopleValues::hasExactly($count, ['headcount', 'recordVersion', 'savedOnPhoneAt', 'subcontractorId', 'tradeId'])
                || ! PeopleValues::isUuid($count['subcontractorId']) || ! PeopleValues::isUuid($count['tradeId'])
                || ! is_int($count['headcount']) || $count['headcount'] < 0 || $count['headcount'] > 5000 || ! self::stamped($count)) {
                return null;
            }
            $subcontractor = strtolower($count['subcontractorId']);
            $trade = strtolower($count['tradeId']);
            if (isset($cleanCounts[$subcontractor.$trade])) {
                return null;
            }
            $cleanCounts[$subcontractor.$trade] = [
                'subcontractorId' => $subcontractor, 'tradeId' => $trade, 'headcount' => $count['headcount'],
                'version' => $count['recordVersion'], 'savedAt' => AttendanceValues::phoneMoment($count['savedOnPhoneAt']),
            ];
        }

        return ['ticks' => array_values($cleanTicks), 'counts' => array_values($cleanCounts)];
    }

    /** An amount for a day in piastres: more than nothing, two decimals at most. */
    public static function piastres(mixed $value): ?int
    {
        if ((! is_int($value) && ! is_float($value)) || ! is_finite((float) $value) || $value <= 0 || $value > self::MAX_AMOUNT) {
            return null;
        }
        $piastres = (int) round($value * 100);

        return abs($piastres - $value * 100) < 0.0001 && $piastres > 0 ? $piastres : null;
    }

    /** @param array<string,mixed> $entry */
    private static function stamped(array $entry): bool
    {
        return is_int($entry['recordVersion']) && $entry['recordVersion'] >= 0 && ($entry['savedOnPhoneAt'] === null || is_string($entry['savedOnPhoneAt']));
    }

    /** Arabic and Persian digits become Latin, and spaces and dashes go, so one number is written one way. */
    private static function plain(mixed $value, int $limit): string|null|false
    {
        if ($value === null) {
            return null;
        }
        if (! is_string($value) || mb_strlen($value) > $limit) {
            return false;
        }
        $value = strtr($value, array_combine(mb_str_split('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'), str_split('01234567890123456789')));
        $value = (string) preg_replace('/[\s\-\x{200E}\x{200F}]+/u', '', $value);

        return $value === '' ? null : $value;
    }
}
