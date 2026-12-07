<?php

namespace Tests\Unit\Site;

use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\Site\Contracts\SiteDisciplineApprovedDesignRevisionReader;
use App\Modules\Site\Contracts\SiteDisciplineContractSourceReader;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use Mockery;
use Tests\TestCase;

/** Owner decision 2026-12-07: mep → Mechanical, Electrical and Plumbing; low-current → Electrical; civil → Structural. */
final class SiteDisciplineTranslationTest extends TestCase
{
    public function test_every_design_package_reaches_the_agreed_site_trades(): void
    {
        self::assertSame(['Architectural'], SiteDisciplineMap::siteDisciplines('architectural'));
        self::assertSame(['Structural'], SiteDisciplineMap::siteDisciplines('structural'));
        self::assertSame(['Mechanical', 'Electrical', 'Plumbing'], SiteDisciplineMap::siteDisciplines('mep'));
        self::assertSame(['Electrical'], SiteDisciplineMap::siteDisciplines('low-current'));
        self::assertSame(['Structural'], SiteDisciplineMap::siteDisciplines('civil'));
        self::assertSame(['Plumbing'], SiteDisciplineMap::siteDisciplines('Plumbing'));
        self::assertSame([], SiteDisciplineMap::siteDisciplines('landscape'));
    }

    public function test_covers_accepts_only_the_mapped_trades(): void
    {
        foreach (['Mechanical', 'Electrical', 'Plumbing'] as $trade) {
            self::assertTrue(SiteDisciplineMap::covers('mep', $trade));
        }
        self::assertFalse(SiteDisciplineMap::covers('mep', 'Structural'));
        self::assertFalse(SiteDisciplineMap::covers('mep', 'mep'));
        self::assertTrue(SiteDisciplineMap::covers('low-current', 'Electrical'));
        self::assertFalse(SiteDisciplineMap::covers('low-current', 'Mechanical'));
        self::assertTrue(SiteDisciplineMap::covers('civil', 'Structural'));
        self::assertFalse(SiteDisciplineMap::covers('civil', 'Architectural'));
        self::assertTrue(SiteDisciplineMap::covers('Electrical', 'Electrical'));
        self::assertFalse(SiteDisciplineMap::covers('Structural', 'Mechanical'));
        self::assertFalse(SiteDisciplineMap::covers('landscape', 'Structural'));
    }

    public function test_one_to_one_codes_are_renamed_and_mep_keeps_its_code(): void
    {
        $expected = ['architectural' => 'Architectural', 'structural' => 'Structural', 'low-current' => 'Electrical', 'civil' => 'Structural', 'mep' => 'mep', 'Mechanical' => 'Mechanical'];
        foreach ($expected as $code => $name) {
            self::assertSame($name, SiteDisciplineApprovedDesignRevisionReader::siteDiscipline($code));
        }
    }

    public function test_site_reads_contract_work_items_and_design_revisions_under_site_names(): void
    {
        self::assertInstanceOf(SiteDisciplineApprovedDesignRevisionReader::class, app(ApprovedDesignRevisionReader::class));

        $inner = Mockery::mock(SiteContractSourceReader::class);
        $inner->shouldReceive('workItemsForSite')->with('contract', 1)->andReturn([
            $this->item('structural'),
            $this->item('mep'),
            $this->item('low-current'),
            $this->item('civil'),
        ]);
        $inner->shouldReceive('workItemForSite')->with('contract', 'item', 1)->andReturn($this->item('architectural'));
        $reader = new SiteDisciplineContractSourceReader($inner);

        self::assertSame(['Structural', 'mep', 'Electrical', 'Structural'], array_map(
            fn (ContractWorkItemSnapshot $item): string => $item->discipline,
            $reader->workItemsForSite('contract', 1),
        ));
        $item = $reader->workItemForSite('contract', 'item', 1);
        self::assertSame('Architectural', $item?->discipline);
        self::assertSame('complex', $item->inspectionClass);
        self::assertInstanceOf(SiteDisciplineContractSourceReader::class, app(SiteContractSourceReader::class));
    }

    private function item(string $discipline): ContractWorkItemSnapshot
    {
        return new ContractWorkItemSnapshot('item', 'contract', 'project', 1, 'file', 'S-001', 'S-001', 'Concrete', $discipline, 'm3', '2000', 'Tower', 'complex');
    }
}
