<?php

namespace Tests\Feature\Tender;

use App\Modules\Tender\Services\TenderEvaluationQueueProjectionCache;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

final class TenderEvaluationQueueProjectionCacheTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_projection_is_scoped_by_account_company_project_tender_package_and_grant_version(): void
    {
        $cache = app(TenderEvaluationQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a', ['attempt-a']);

        self::assertSame(['attempt-a'], $cache->get('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-b', 'company-a', 'project-a', 'tender-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-b', 'project-a', 'tender-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-b', 'tender-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'tender-b', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'tender-a', 4, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-b'));
    }

    public function test_invalidation_removes_only_the_selected_tender_queues(): void
    {
        $cache = app(TenderEvaluationQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a', ['attempt-a']);
        $cache->put('account-a', 'company-a', 'project-a', 'tender-b', 3, 'grant-a', ['attempt-b']);

        $cache->invalidateTender('tender-a');

        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a'));
        self::assertSame(['attempt-b'], $cache->get('account-a', 'company-a', 'project-a', 'tender-b', 3, 'grant-a'));
    }

    public function test_valid_empty_queue_is_distinct_from_cache_miss(): void
    {
        $cache = app(TenderEvaluationQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a', []);

        self::assertSame([], $cache->get('account-a', 'company-a', 'project-a', 'tender-a', 3, 'grant-a'));
    }
}
