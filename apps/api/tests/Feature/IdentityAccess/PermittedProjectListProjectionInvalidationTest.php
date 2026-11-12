<?php

namespace Tests\Feature\IdentityAccess;

use App\Modules\IdentityAccess\Services\PermittedProjectListProjectionCache;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\TestCase;
use Throwable;

final class PermittedProjectListProjectionInvalidationTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_account_projection_is_invalidated_only_after_the_outer_transaction_commits(): void
    {
        $accountId = (string) Str::uuid();
        $key = 'commit-'.Str::uuid();
        $projection = [
            'data' => [['id' => '70000000-0000-4000-8000-000000000001', 'label' => 'Synthetic project', 'record_version' => 1]],
            'page' => ['item_count' => 1, 'next_cursor' => null],
        ];
        $cache = app(PermittedProjectListProjectionCache::class);
        $cache->put($accountId, $key, $projection);

        DB::beginTransaction();
        try {
            $cache->invalidateCustomerAccount($accountId);

            self::assertSame($projection, $cache->get($accountId, $key), 'A projection must remain available until its grant transaction commits.');

            DB::commit();

            self::assertNull($cache->get($accountId, $key), 'A committed grant change must invalidate the account projection.');
        } catch (Throwable $exception) {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            throw $exception;
        } finally {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            $cache->invalidateCustomerAccount($accountId);
        }
    }

    public function test_rolled_back_grant_transaction_preserves_the_account_projection(): void
    {
        $accountId = (string) Str::uuid();
        $key = 'rollback-'.Str::uuid();
        $projection = [
            'data' => [['id' => '70000000-0000-4000-8000-000000000002', 'label' => 'Synthetic project', 'record_version' => 1]],
            'page' => ['item_count' => 1, 'next_cursor' => null],
        ];
        $cache = app(PermittedProjectListProjectionCache::class);
        $cache->put($accountId, $key, $projection);

        DB::beginTransaction();
        try {
            $cache->invalidateCustomerAccount($accountId);

            self::assertSame($projection, $cache->get($accountId, $key), 'A projection must remain available while a grant change is uncommitted.');

            DB::rollBack();

            self::assertSame($projection, $cache->get($accountId, $key), 'A rolled-back grant change must not invalidate the account projection.');
        } catch (Throwable $exception) {
            while (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            throw $exception;
        } finally {
            if (DB::transactionLevel() > 0) {
                DB::rollBack();
            }

            $cache->invalidateCustomerAccount($accountId);
        }
    }
}
