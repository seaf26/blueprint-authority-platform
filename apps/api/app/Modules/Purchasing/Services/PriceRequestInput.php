<?php

namespace App\Modules\Purchasing\Services;

use Illuminate\Support\Str;

/** Reads what a person typed on a price request or an offer; null when any of it is not allowed (spec 364, part 4). */
final class PriceRequestInput
{
    public const MAX_SUPPLIERS = 10;

    /** EGP 1,000,000,000, in piastres. */
    public const MAX_PRICE_MINOR = 100_000_000_000;

    private const OFFER_KEYS = ['arrivesBy', 'declined', 'deliveryMinor', 'note', 'paymentDays', 'prices', 'validUntil'];

    /**
     * @param  array<string,mixed>  $input
     * @return array{materialRequestId:string,lineIds:list<string>,supplierIds:list<string>,answerBy:string,deliverTo:string,message:?string}|null
     */
    public static function request(array $input): ?array
    {
        $deliverTo = PurchasingText::clean($input['deliverTo'] ?? null, 300, true);
        $message = PurchasingText::clean($input['message'] ?? null, 1000, false, true);
        $lines = self::ids($input['lineIds'] ?? null, MaterialRequestInput::MAX_LINES);
        $suppliers = self::ids($input['supplierIds'] ?? null, self::MAX_SUPPLIERS);
        if (! Str::isUuid($input['materialRequestId'] ?? null) || $lines === null || $suppliers === null || ! is_string($deliverTo) || $message === false
            || ! MaterialRequestInput::isDate($input['answerBy'] ?? null)) {
            return null;
        }

        return [
            'materialRequestId' => strtolower($input['materialRequestId']), 'lineIds' => $lines, 'supplierIds' => $suppliers,
            'answerBy' => $input['answerBy'], 'deliverTo' => $deliverTo, 'message' => $message,
        ];
    }

    /** @return list<string>|null */
    public static function ids(mixed $value, int $max): ?array
    {
        if (! is_array($value) || ! array_is_list($value) || $value === [] || count($value) > $max) {
            return null;
        }
        foreach ($value as $id) {
            if (! Str::isUuid($id)) {
                return null;
            }
        }
        $ids = array_map(strtolower(...), $value);

        return count(array_unique($ids)) === count($ids) ? $ids : null;
    }

    /**
     * One supplier's answer: prices, or "will not offer".
     *
     * @param  list<string>  $lineIds  the materials that were asked for
     * @return array{prices:array<string,int>,row:array<string,mixed>}|null
     */
    public static function offer(mixed $input, array $lineIds): ?array
    {
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        if ($keys !== self::OFFER_KEYS || ! is_bool($input['declined'])) {
            return null;
        }
        $note = PurchasingText::clean($input['note'], 1000, false, true);
        if ($note === false) {
            return null;
        }
        if ($input['declined']) {
            return ['prices' => [], 'row' => [
                'state' => 'declined', 'delivery_minor' => null, 'arrives_by' => null, 'valid_until' => null, 'payment_days' => null, 'note' => $note,
            ]];
        }
        $days = $input['paymentDays'];
        if (! self::amount($input['deliveryMinor'], 0) || ! MaterialRequestInput::isDate($input['arrivesBy'])
            || ($input['validUntil'] !== null && ! MaterialRequestInput::isDate($input['validUntil']))
            || ($days !== null && (! is_int($days) || $days < 0 || $days > 365))
            || ! is_array($input['prices']) || ! array_is_list($input['prices']) || count($input['prices']) !== count($lineIds)) {
            return null;
        }
        $prices = [];
        $seen = [];
        foreach ($input['prices'] as $price) {
            $keys = is_array($price) ? array_keys($price) : [];
            sort($keys);
            if ($keys !== ['lineId', 'unitPriceMinor'] || ! in_array($price['lineId'], $lineIds, true) || in_array($price['lineId'], $seen, true)
                || ($price['unitPriceMinor'] !== null && ! self::amount($price['unitPriceMinor'], 1))) {
                return null;
            }
            $seen[] = $price['lineId'];
            if ($price['unitPriceMinor'] !== null) {
                $prices[$price['lineId']] = $price['unitPriceMinor'];
            }
        }

        // An answer without a single price is "will not offer", which has its own button.
        return $prices === [] ? null : ['prices' => $prices, 'row' => [
            'state' => 'priced', 'delivery_minor' => $input['deliveryMinor'], 'arrives_by' => $input['arrivesBy'],
            'valid_until' => $input['validUntil'], 'payment_days' => $days, 'note' => $note,
        ]];
    }

    private static function amount(mixed $value, int $min): bool
    {
        return is_int($value) && $value >= $min && $value <= self::MAX_PRICE_MINOR;
    }
}
