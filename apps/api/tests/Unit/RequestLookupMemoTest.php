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

    public function test_nothing_is_remembered_while_a_transaction_is_open(): void
    {
        $memo = new RequestLookupMemo;
        $loads = 0;
        $load = function () use (&$loads): int {
            return ++$loads;
        };

        self::assertSame(1, $memo->remember('a', $load));

        $memo->transactionBegan(1);
        self::assertSame(2, $memo->remember('a', $load), 'the answer from before the transaction is not reused');
        self::assertSame(3, $memo->remember('a', $load), 'every read inside the transaction loads again');

        $memo->transactionBegan(2);
        $memo->transactionEnded(1);
        self::assertSame(4, $memo->remember('a', $load), 'an inner transaction ending does not resume remembering');

        $memo->transactionEnded(0);
        self::assertSame(5, $memo->remember('a', $load), 'nothing read inside the transaction was kept');
        self::assertSame(5, $memo->remember('a', $load), 'remembering resumes after the outermost transaction');
    }

    public function test_remembering_pauses_from_the_first_announced_transaction_and_reset_clears_it(): void
    {
        $memo = new RequestLookupMemo;
        $loads = 0;
        $load = function () use (&$loads): int {
            return ++$loads;
        };

        // Feature tests already sit inside an unannounced outer transaction, so the first announced level is 2.
        $memo->transactionBegan(2);
        $memo->remember('a', $load);
        $memo->remember('a', $load);
        self::assertSame(2, $loads);
        $memo->transactionEnded(1);
        $memo->remember('a', $load);
        $memo->remember('a', $load);
        self::assertSame(3, $loads);

        $memo->transactionBegan(2);
        $memo->reset();
        $memo->remember('b', $load);
        $memo->remember('b', $load);
        self::assertSame(4, $loads, 'reset ends the pause and empties the memory');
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
