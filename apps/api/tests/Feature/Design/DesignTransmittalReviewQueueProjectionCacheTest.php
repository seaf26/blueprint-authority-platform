<?php

namespace Tests\Feature\Design;

use App\Modules\Design\Services\DesignTransmittalReviewQueueProjectionCache;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

final class DesignTransmittalReviewQueueProjectionCacheTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_projection_is_scoped_by_reviewer_project_and_current_authority_version(): void
    {
        $cache = app(DesignTransmittalReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 3, 'grant-a', ['transmittal-a']);

        self::assertSame(['transmittal-a'], $cache->get('account-a', 'company-a', 'project-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-b', 'company-a', 'project-a', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-b', 3, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 4, 'grant-a'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 3, 'grant-b'));
    }

    public function test_project_invalidation_removes_only_that_projects_review_queues(): void
    {
        $cache = app(DesignTransmittalReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 3, 'grant-a', ['transmittal-a']);
        $cache->put('account-a', 'company-a', 'project-b', 3, 'grant-a', ['transmittal-b']);

        $cache->invalidateProject('project-a');

        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 3, 'grant-a'));
        self::assertSame(['transmittal-b'], $cache->get('account-a', 'company-a', 'project-b', 3, 'grant-a'));
    }

    public function test_valid_empty_queue_is_distinct_from_cache_miss(): void
    {
        $cache = app(DesignTransmittalReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 3, 'grant-a', []);

        self::assertSame([], $cache->get('account-a', 'company-a', 'project-a', 3, 'grant-a'));
    }
}
