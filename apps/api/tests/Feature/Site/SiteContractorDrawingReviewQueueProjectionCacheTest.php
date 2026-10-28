<?php

namespace Tests\Feature\Site;

use App\Modules\Site\Services\SiteContractorDrawingReviewQueueProjectionCache;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

final class SiteContractorDrawingReviewQueueProjectionCacheTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        config(['cache.stores.redis' => ['driver' => 'array', 'serialize' => false]]);
        Cache::forgetDriver('redis');
        Cache::store('redis')->flush();
    }

    public function test_projection_is_scoped_to_actor_company_project_contract_revision_and_live_grants(): void
    {
        $cache = app(SiteContractorDrawingReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'contract-a', 3, 'grant-set-1', ['drawing-a']);

        self::assertSame(['drawing-a'], $cache->get('account-a', 'company-a', 'project-a', 'contract-a', 3, 'grant-set-1'));
        self::assertNull($cache->get('account-b', 'company-a', 'project-a', 'contract-a', 3, 'grant-set-1'));
        self::assertNull($cache->get('account-a', 'company-b', 'project-a', 'contract-a', 3, 'grant-set-1'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-b', 'contract-a', 3, 'grant-set-1'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'contract-b', 3, 'grant-set-1'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'contract-a', 4, 'grant-set-1'));
        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'contract-a', 3, 'grant-set-2'));
    }

    public function test_invalidating_one_contract_does_not_clear_another_contract_projection(): void
    {
        $cache = app(SiteContractorDrawingReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'contract-a', 1, 'grant-a', ['drawing-a']);
        $cache->put('account-a', 'company-a', 'project-a', 'contract-b', 1, 'grant-b', ['drawing-b']);

        $cache->invalidateContract('contract-a');

        self::assertNull($cache->get('account-a', 'company-a', 'project-a', 'contract-a', 1, 'grant-a'));
        self::assertSame(['drawing-b'], $cache->get('account-a', 'company-a', 'project-a', 'contract-b', 1, 'grant-b'));
    }

    public function test_empty_candidate_lists_are_valid_cached_projections(): void
    {
        $cache = app(SiteContractorDrawingReviewQueueProjectionCache::class);
        $cache->put('account-a', 'company-a', 'project-a', 'contract-a', 1, 'grant-a', []);

        self::assertSame([], $cache->get('account-a', 'company-a', 'project-a', 'contract-a', 1, 'grant-a'));
    }
}
