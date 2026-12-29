<?php

namespace Tests\Unit;

use App\Support\Json;
use FilesystemIterator;
use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

final class JsonSameValueTest extends TestCase
{
    public function test_the_order_of_named_fields_does_not_matter_at_any_depth(): void
    {
        $built = ['recordType' => 'ncr', 'recordId' => 'a', 'businessVersion' => 1];
        $stored = ['recordId' => 'a', 'recordType' => 'ncr', 'businessVersion' => 1];

        self::assertNotSame($built, $stored);
        self::assertTrue(Json::sameValue($stored, $built));
        self::assertTrue(Json::sameValue(['refs' => [$stored]], ['refs' => [$built]]));
    }

    public function test_a_different_value_type_field_or_list_order_is_still_a_difference(): void
    {
        $built = ['recordType' => 'ncr', 'recordId' => 'a', 'businessVersion' => 1];

        self::assertFalse(Json::sameValue(null, $built));
        self::assertFalse(Json::sameValue(['recordId' => 'b', 'recordType' => 'ncr', 'businessVersion' => 1], $built));
        self::assertFalse(Json::sameValue(['recordId' => 'a', 'recordType' => 'ncr', 'businessVersion' => '1'], $built));
        self::assertFalse(Json::sameValue(['recordId' => 'a', 'recordType' => 'ncr'], $built));
        self::assertFalse(Json::sameValue($built + ['extra' => null], $built));
        self::assertFalse(Json::sameValue(['a', 'b'], ['b', 'a']));
    }

    /**
     * MySQL returns the fields of a stored JSON object in its own order, so `===` against an array built in PHP
     * never matches. That broke repeated requests and stopped notices from being created (24 Dec 2026).
     */
    public function test_saved_references_are_never_compared_with_a_built_array_by_identity(): void
    {
        $field = "'(?:source|scope|producer|attribution|result|target|reference|ref|\\w+[rR]ef)'";
        $built = "(?:\\[\\s*'\\w+'\\s*=>|\\$(?:record|recordRef|reference|target|ref|expectedReference|expectedTarget)(?![\\w\\[\\-]))";
        $offenders = [];
        $files = new RecursiveIteratorIterator(new RecursiveDirectoryIterator(dirname(__DIR__, 2).'/app', FilesystemIterator::SKIP_DOTS));
        foreach ($files as $file) {
            if ($file->getExtension() !== 'php') {
                continue;
            }
            $code = (string) file_get_contents($file->getPathname());
            if (preg_match_all('/\['.$field.'\](?:\s*\?\?\s*null\s*\))?\s*(?:===|!==)\s*'.$built.'/', $code, $matches, PREG_OFFSET_CAPTURE)) {
                foreach ($matches[0] as [$text, $offset]) {
                    $offenders[] = $file->getFilename().':'.(substr_count($code, "\n", 0, $offset) + 1).' '.$text;
                }
            }
        }

        self::assertSame([], $offenders, 'Use App\Support\Json::sameValue() to compare a saved JSON value with a built array.');
    }
}
