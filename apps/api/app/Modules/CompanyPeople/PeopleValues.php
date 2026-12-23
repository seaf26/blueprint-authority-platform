<?php

namespace App\Modules\CompanyPeople;

use DateTimeImmutable;
use Illuminate\Support\Str;

/** Checks what a person typed. Each reader answers null when the value cannot be accepted. */
final class PeopleValues
{
    /** Paper kinds. Only "other" needs a title; safety training is always a safety paper. */
    public const PAPER_KINDS = ['national-id', 'work-contract', 'syndicate-card', 'safety-training', 'driving-licence', 'health-certificate', 'other'];

    /** @return array{name_ar:?string,name_en:?string,job_ar:?string,job_en:?string,project_id:?string,started_on:?string,left_on:?string,customer_account_id:?string}|null */
    public static function person(mixed $value): ?array
    {
        $keys = ['accountId', 'jobAr', 'jobEn', 'leftOn', 'nameAr', 'nameEn', 'projectId', 'startedOn'];
        if (! self::hasExactly($value, $keys)) {
            return null;
        }
        foreach (['nameAr' => 160, 'nameEn' => 160, 'jobAr' => 120, 'jobEn' => 120] as $key => $limit) {
            if (! self::isLine($value[$key], $limit)) {
                return null;
            }
        }
        foreach (['startedOn', 'leftOn'] as $key) {
            if ($value[$key] !== null && ! self::isDate($value[$key])) {
                return null;
            }
        }
        foreach (['projectId', 'accountId'] as $key) {
            if ($value[$key] !== null && ! self::isUuid($value[$key])) {
                return null;
            }
        }
        $row = [
            'name_ar' => self::clean($value['nameAr']), 'name_en' => self::clean($value['nameEn']),
            'job_ar' => self::clean($value['jobAr']), 'job_en' => self::clean($value['jobEn']),
            'project_id' => $value['projectId'], 'started_on' => $value['startedOn'], 'left_on' => $value['leftOn'],
            'customer_account_id' => $value['accountId'],
        ];
        $named = ($row['name_ar'] ?? $row['name_en']) !== null && ($row['job_ar'] ?? $row['job_en']) !== null;
        $inOrder = $row['started_on'] === null || $row['left_on'] === null || $row['left_on'] >= $row['started_on'];

        return $named && $inOrder ? $row : null;
    }

    /** @return array{kind:string,title:?string,is_safety:bool,number:?string,valid_until:?string}|null */
    public static function paper(mixed $value): ?array
    {
        if (! self::hasExactly($value, ['isSafety', 'kind', 'number', 'title', 'validUntil'])
            || ! in_array($value['kind'], self::PAPER_KINDS, true) || ! is_bool($value['isSafety'])
            || ! self::isLine($value['title'], 120) || ! self::isLine($value['number'], 60)
            || ($value['validUntil'] !== null && ! self::isDate($value['validUntil']))) {
            return null;
        }
        $title = self::clean($value['title']);
        if ($value['kind'] === 'other' && $title === null) {
            return null;
        }

        return [
            'kind' => $value['kind'], 'title' => $title,
            'is_safety' => $value['kind'] === 'safety-training' || ($value['kind'] === 'other' && $value['isSafety']),
            'number' => self::clean($value['number']), 'valid_until' => $value['validUntil'],
        ];
    }

    /** Free text of one or more lines, or null when it is empty, too long or holds control characters. */
    public static function note(mixed $value, int $limit): ?string
    {
        if (! is_string($value) || mb_strlen($value) > $limit || preg_match('/[\x00-\x08\x0B\x0C\x0E-\x1F]/u', $value) !== 0) {
            return null;
        }

        return self::clean($value);
    }

    public static function isUuid(mixed $value): bool
    {
        return is_string($value) && Str::isUuid($value);
    }

    /** @param list<string> $keys sorted */
    public static function hasExactly(mixed $value, array $keys): bool
    {
        if (! is_array($value)) {
            return false;
        }
        $given = array_keys($value);
        sort($given);

        return $given === $keys;
    }

    private static function isLine(mixed $value, int $limit): bool
    {
        return $value === null || (is_string($value) && mb_strlen($value) <= $limit && preg_match('/[\x00-\x1F\x7F]/u', $value) === 0);
    }

    private static function isDate(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/^(19|20|21)\d{2}-\d{2}-\d{2}$/', $value) !== 1) {
            return false;
        }
        $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

        return $date !== false && $date->format('Y-m-d') === $value;
    }

    private static function clean(?string $value): ?string
    {
        $value = $value === null ? '' : trim($value);

        return $value === '' ? null : $value;
    }
}
