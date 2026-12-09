<?php

namespace App\Modules\Site\Itp;

use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Forms\SiteFormCatalogue;
use Illuminate\Support\Str;

/**
 * The lines of an Inspection and Test Plan (spec 341). Each line says what is checked, on which part of the work,
 * how often and by which record:
 *  - scope: one BOQ line ("line"), every BOQ line whose code starts with a prefix ("prefix"), or a whole site
 *    discipline ("discipline");
 *  - check: "inspection" (an inspection request) or a site form type such as cube-test-report or pressure-test;
 *  - frequency: once, at each pour, every N m³ poured, or every N days from the first work on the scope;
 *  - point: hold, witness or review; plus specification reference, acceptance criteria and the responsible party;
 *  - dueWithinDays: optional; when set, a missing check becomes overdue that many days after it fell due. Left
 *    empty, a missing check is shown as missing and never as overdue (no grace period is decided for anyone).
 */
final class SiteItpLines
{
    public const SCOPES = ['line', 'prefix', 'discipline'];

    public const FREQUENCIES = ['once', 'eachPour', 'perVolume', 'everyDays'];

    public const POINTS = ['hold', 'witness', 'review'];

    public const PARTIES = ['contractor', 'consultant'];

    public const MAX_LINES = 300;

    private const KEYS = [
        'activity', 'check', 'codePrefix', 'criteria', 'discipline', 'dueWithinDays', 'every', 'frequency', 'key', 'point',
        'responsible', 'scope', 'specRef', 'workItemId',
    ];

    /**
     * Checks and cleans the lines; null when anything is not allowed. workItemCode is filled later by the service from
     * the contract's own BOQ.
     *
     * @return list<array<string,mixed>>|null
     */
    public static function normalize(mixed $lines): ?array
    {
        if (! is_array($lines) || ! array_is_list($lines) || count($lines) > self::MAX_LINES) {
            return null;
        }
        $clean = [];
        $keys = [];
        foreach ($lines as $line) {
            $one = self::line($line);
            if ($one === null || isset($keys[$one['key']])) {
                return null;
            }
            $keys[$one['key']] = true;
            $clean[] = $one;
        }

        return $clean;
    }

    /**
     * @param  array<int,mixed>  $lines
     * @return list<string> the work item ids named by "line" scopes
     */
    public static function workItemIds(array $lines): array
    {
        $ids = [];
        foreach ($lines as $line) {
            if (is_array($line) && ($line['scope'] ?? null) === 'line' && is_string($line['workItemId'] ?? null)) {
                $ids[] = $line['workItemId'];
            }
        }

        return array_values(array_unique($ids));
    }

    /** @return array<string,mixed>|null */
    private static function line(mixed $line): ?array
    {
        if (! is_array($line) || array_is_list($line) && $line !== []) {
            return null;
        }
        $given = array_keys($line);
        if (array_diff($given, self::KEYS) !== [] || array_diff(['key', 'discipline', 'scope', 'activity', 'check', 'frequency', 'point', 'responsible'], $given) !== []) {
            return null;
        }
        $key = $line['key'];
        $scope = $line['scope'];
        $frequency = $line['frequency'];
        $check = $line['check'];
        if (! is_string($key) || preg_match('/\A[a-z0-9][a-z0-9-]{0,39}\z/', $key) !== 1
            || ! in_array($line['discipline'], SiteDisciplineMap::SITE_DISCIPLINES, true)
            || ! in_array($scope, self::SCOPES, true) || ! in_array($frequency, self::FREQUENCIES, true)
            || ! in_array($line['point'], self::POINTS, true) || ! in_array($line['responsible'], self::PARTIES, true)
            || ! is_string($check) || ($check !== 'inspection' && SiteFormCatalogue::find($check) === null)) {
            return null;
        }
        $activity = self::text($line['activity'], 300);
        $specRef = self::text($line['specRef'] ?? '', 200);
        $criteria = self::text($line['criteria'] ?? '', 1000);
        if ($activity === null || $activity === '' || $specRef === null || $criteria === null) {
            return null;
        }
        $workItemId = $line['workItemId'] ?? null;
        $prefix = $line['codePrefix'] ?? null;
        if ($scope === 'line') {
            if (! is_string($workItemId) || ! Str::isUuid($workItemId)) {
                return null;
            }
            $workItemId = strtolower($workItemId);
        } elseif ($workItemId !== null) {
            return null;
        }
        if ($scope === 'prefix') {
            $prefix = self::text($prefix, 40);
            if ($prefix === null || $prefix === '') {
                return null;
            }
        } elseif ($prefix !== null) {
            return null;
        }
        $every = $line['every'] ?? null;
        if (in_array($frequency, ['perVolume', 'everyDays'], true)) {
            if (! is_int($every) && ! is_float($every) || $every <= 0 || $every > 100000
                || $frequency === 'everyDays' && (! is_int($every) || $every > 365)) {
                return null;
            }
            $every = $frequency === 'everyDays' ? (int) $every : round((float) $every, 2);
        } elseif ($every !== null) {
            return null;
        }
        $due = $line['dueWithinDays'] ?? null;
        if ($due !== null && (! is_int($due) || $due < 0 || $due > 365)) {
            return null;
        }

        return [
            'key' => $key, 'discipline' => $line['discipline'], 'scope' => $scope, 'workItemId' => $workItemId,
            'workItemCode' => null, 'codePrefix' => $prefix, 'activity' => $activity, 'check' => $check,
            'frequency' => $frequency, 'every' => $every, 'point' => $line['point'], 'specRef' => $specRef,
            'criteria' => $criteria, 'responsible' => $line['responsible'], 'dueWithinDays' => $due,
        ];
    }

    private static function text(mixed $value, int $max): ?string
    {
        if (! is_string($value)) {
            return null;
        }
        $value = trim(str_replace("\r\n", "\n", $value));

        return mb_strlen($value) > $max ? null : $value;
    }
}
