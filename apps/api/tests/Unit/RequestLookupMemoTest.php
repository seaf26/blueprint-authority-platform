<?php

namespace Tests\Unit;

use App\Support\RequestLookupMemo;
use PHPUnit\Framework\TestCase;

final class RequestLookupMemoTest extends TestCase
{
    public function test_it_loads_once_per_key_including_null_until_forgotten(): void
    {
        $memo = new RequestLookupMemo;
        $loads = 0;
        $load = function () use (&$loads): ?string {
            $loads++;

            return null;
        };

        self::assertNull($memo->remember('a', $load));
        self::assertNull($memo->remember('a', $load));
        self::assertSame(1, $loads, 'a remembered null is not reloaded');

        $memo->forgetAll();
        $memo->remember('a', $load);
        self::assertSame(2, $loads);
    }

    public function test_only_writes_to_remembered_tables_empty_the_memory(): void
    {
        self::assertTrue(RequestLookupMemo::writesRememberedTable('update `customer_accounts` set `status` = ?'));
        self::assertTrue(RequestLookupMemo::writesRememberedTable('insert into "companies" ("id") values (?)'));
        self::assertTrue(RequestLookupMemo::writesRememberedTable('  DELETE FROM customer_account_login_identities WHERE id = ?'));
        self::assertTrue(RequestLookupMemo::writesRememberedTable('update `projects` set `label` = ?'));
        self::assertFalse(RequestLookupMemo::writesRememberedTable('select * from `customer_accounts` where `id` = ?'));
        self::assertFalse(RequestLookupMemo::writesRememberedTable('update `design_drawings` set `title` = ?'));
    }
}
