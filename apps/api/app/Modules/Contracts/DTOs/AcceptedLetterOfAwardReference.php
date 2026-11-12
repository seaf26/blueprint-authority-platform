<?php

namespace App\Modules\Contracts\DTOs;

use Illuminate\Support\Str;

/** Parses only the exact accepted LOA reference shapes used by Tender and Contracts. */
final readonly class AcceptedLetterOfAwardReference
{
    private const RECORD_TYPES = ['letter-of-award', 'tender.loa'];

    /** @return array{recordType:string,recordId:string,businessVersion:int}|null */
    public static function from(mixed $value): ?array
    {
        if (is_string($value)) {
            $value = json_decode($value, true);
        }
        if (! is_array($value)) {
            return null;
        }

        foreach ([['recordType', 'record_type'], ['recordId', 'record_id'], ['businessVersion', 'business_version']] as [$camel, $snake]) {
            if (array_key_exists($camel, $value) && array_key_exists($snake, $value) && $value[$camel] !== $value[$snake]) {
                return null;
            }
        }

        $recordType = $value['recordType'] ?? $value['record_type'] ?? null;
        $recordId = $value['recordId'] ?? $value['record_id'] ?? null;
        $businessVersion = $value['businessVersion'] ?? $value['business_version'] ?? null;

        if (! is_string($recordType)
            || ! in_array($recordType, self::RECORD_TYPES, true)
            || ! is_string($recordId)
            || ! Str::isUuid($recordId)
            || ! is_int($businessVersion)
            || $businessVersion < 1) {
            return null;
        }

        return [
            'recordType' => $recordType,
            'recordId' => $recordId,
            'businessVersion' => $businessVersion,
        ];
    }
}
