<?php

namespace App\Modules\Purchasing\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Str;

/** Reads what a person typed on a material request; null when any of it is not allowed (spec 364). */
final class MaterialRequestInput
{
    public const MAX_LINES = 20;

    private const LINE_KEYS = ['detail', 'material', 'quantity', 'unit'];

    /**
     * @param  array<string,mixed>  $input
     * @return array{workItemId:string,neededBy:string,place:string,note:?string,overNeedReason:?string,lines:list<array{material:string,detail:?string,unit:string,quantity:string}>}|null
     */
    public static function read(array $input): ?array
    {
        $workItemId = $input['workItemId'] ?? null;
        $neededBy = $input['neededBy'] ?? null;
        $place = PurchasingText::clean($input['place'] ?? null, 200, true);
        $note = PurchasingText::clean($input['note'] ?? null, 1000, false, true);
        $reason = PurchasingText::clean($input['overNeedReason'] ?? null, 1000, false, true);
        $rows = $input['lines'] ?? null;
        if (! is_string($workItemId) || ! Str::isUuid($workItemId) || ! self::isDate($neededBy) || ! is_string($place)
            || $note === false || $reason === false || ! is_array($rows) || ! array_is_list($rows) || $rows === [] || count($rows) > self::MAX_LINES) {
            return null;
        }
        $lines = [];
        foreach ($rows as $row) {
            $keys = is_array($row) ? array_keys($row) : [];
            sort($keys);
            if ($keys !== self::LINE_KEYS) {
                return null;
            }
            $material = PurchasingText::clean($row['material'], 160, true);
            $detail = PurchasingText::clean($row['detail'], 200);
            $unit = PurchasingText::clean($row['unit'], 20, true);
            $quantity = $row['quantity'];
            if (! is_string($material) || $detail === false || ! is_string($unit) || ! is_string($quantity)
                || preg_match('/^\d{1,9}(\.\d{1,3})?$/', $quantity) !== 1 || (float) $quantity <= 0) {
                return null;
            }
            [$whole, $part] = array_pad(explode('.', $quantity), 2, '');
            $lines[] = ['material' => $material, 'detail' => $detail, 'unit' => $unit, 'quantity' => (ltrim($whole, '0') ?: '0').'.'.str_pad($part, 3, '0')];
        }

        return ['workItemId' => strtolower($workItemId), 'neededBy' => $neededBy, 'place' => $place, 'note' => $note, 'overNeedReason' => $reason, 'lines' => $lines];
    }

    /** The phone's own time, kept only when it is believable; the arrival time stays the official one. */
    public static function phoneTime(mixed $value): ?CarbonImmutable
    {
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/', $value) !== 1) {
            return null;
        }
        $time = CarbonImmutable::parse($value);

        return $time->greaterThan(now()->addMinutes(5)) || $time->lessThan(now()->subDays(30)) ? null : $time;
    }

    public static function isDate(mixed $value): bool
    {
        if (! is_string($value) || preg_match('/^\d{4}-\d{2}-\d{2}$/', $value) !== 1) {
            return false;
        }
        [$year, $month, $day] = array_map('intval', explode('-', $value));

        return checkdate($month, $day, $year);
    }
}
