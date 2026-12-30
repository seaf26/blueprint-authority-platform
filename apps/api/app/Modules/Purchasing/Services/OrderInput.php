<?php

namespace App\Modules\Purchasing\Services;

/** Reads what a person changed on a purchase order; null when any of it is not allowed (spec 382). */
final class OrderInput
{
    private const KEYS = ['deliverBy', 'deliverTo', 'deliveryMinor', 'lines', 'note', 'paymentDays', 'reason'];

    /**
     * @param  list<string>  $lineIds  the materials of the order: all of them, once each
     * @return array{lines:array<string,array{quantity:string,unitPriceMinor:int}>,row:array<string,mixed>,reason:?string}|null
     */
    public static function read(mixed $input, array $lineIds): ?array
    {
        $keys = is_array($input) ? array_keys($input) : [];
        sort($keys);
        if ($keys !== self::KEYS || ! is_array($input['lines']) || ! array_is_list($input['lines']) || count($input['lines']) !== count($lineIds)) {
            return null;
        }
        $deliverTo = PurchasingText::clean($input['deliverTo'], 300, true);
        $note = PurchasingText::clean($input['note'], 1000, false, true);
        $reason = PurchasingText::clean($input['reason'], 1000, false, true);
        $days = $input['paymentDays'];
        if (! is_string($deliverTo) || $note === false || $reason === false || ! MaterialRequestInput::isDate($input['deliverBy'])
            || ! self::amount($input['deliveryMinor'], 0) || ($days !== null && (! is_int($days) || $days < 0 || $days > 365))) {
            return null;
        }
        $lines = [];
        $any = false;
        foreach ($input['lines'] as $line) {
            $keys = is_array($line) ? array_keys($line) : [];
            sort($keys);
            if ($keys !== ['lineId', 'quantity', 'unitPriceMinor'] || ! in_array($line['lineId'], $lineIds, true) || isset($lines[$line['lineId']])
                || ! is_string($line['quantity']) || preg_match('/^\d{1,9}(\.\d{1,3})?$/', $line['quantity']) !== 1 || ! self::amount($line['unitPriceMinor'], 1)) {
                return null;
            }
            [$whole, $part] = array_pad(explode('.', $line['quantity']), 2, '');
            $quantity = (ltrim($whole, '0') ?: '0').'.'.str_pad($part, 3, '0');
            $any = $any || $quantity !== '0.000';
            $lines[$line['lineId']] = ['quantity' => $quantity, 'unitPriceMinor' => $line['unitPriceMinor']];
        }

        // An order for nothing is a cancelled order, which has its own button.
        return ! $any ? null : ['lines' => $lines, 'reason' => $reason, 'row' => [
            'deliver_to' => $deliverTo, 'deliver_by' => $input['deliverBy'], 'payment_days' => $days, 'note' => $note, 'delivery_minor' => $input['deliveryMinor'],
        ]];
    }

    private static function amount(mixed $value, int $min): bool
    {
        return is_int($value) && $value >= $min && $value <= PriceRequestInput::MAX_PRICE_MINOR;
    }
}
