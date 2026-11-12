<?php

namespace Tests\Unit\Contracts;

use App\Modules\Contracts\DTOs\AcceptedLetterOfAwardReference;
use PHPUnit\Framework\TestCase;

final class AcceptedLetterOfAwardReferenceTest extends TestCase
{
    public function test_malformed_json_is_unavailable(): void
    {
        self::assertNull(AcceptedLetterOfAwardReference::from('{malformed-json'));
    }

    public function test_contracts_and_tender_record_names_are_accepted_with_exact_revision_facts(): void
    {
        self::assertSame([
            'recordType' => 'letter-of-award',
            'recordId' => '78000000-0000-0000-0000-000000000092',
            'businessVersion' => 1,
        ], AcceptedLetterOfAwardReference::from([
            'record_type' => 'letter-of-award',
            'record_id' => '78000000-0000-0000-0000-000000000092',
            'business_version' => 1,
        ]));

        self::assertSame([
            'recordType' => 'tender.loa',
            'recordId' => '78000000-0000-0000-0000-000000000092',
            'businessVersion' => 1,
        ], AcceptedLetterOfAwardReference::from(json_encode([
            'recordType' => 'tender.loa',
            'recordId' => '78000000-0000-0000-0000-000000000092',
            'businessVersion' => 1,
        ], JSON_THROW_ON_ERROR)));
    }

    public function test_unknown_types_invalid_ids_versions_and_conflicting_aliases_are_rejected(): void
    {
        $id = '78000000-0000-0000-0000-000000000092';
        foreach ([
            ['recordType' => 'unrelated.record', 'recordId' => $id, 'businessVersion' => 1],
            ['recordType' => 'letter-of-award', 'recordId' => 'not-a-uuid', 'businessVersion' => 1],
            ['recordType' => 'letter-of-award', 'recordId' => $id, 'businessVersion' => 0],
            ['recordType' => 'letter-of-award', 'recordId' => $id, 'businessVersion' => '1'],
            ['recordType' => 'letter-of-award', 'record_type' => 'tender.loa', 'recordId' => $id, 'businessVersion' => 1],
        ] as $reference) {
            self::assertNull(AcceptedLetterOfAwardReference::from($reference));
        }
    }
}
