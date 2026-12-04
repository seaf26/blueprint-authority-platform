<?php

namespace Tests\Unit\Site;

use App\Modules\Contracts\DTOs\ContractWorkItemSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\Site\Contracts\SiteDisciplineApprovedDesignRevisionReader;
use App\Modules\Site\Contracts\SiteDisciplineContractSourceReader;
use Mockery;
use Tests\TestCase;

final class SiteDisciplineTranslationTest extends TestCase
{
    public function test_only_the_design_codes_with_an_exact_site_name_are_translated(): void
    {
        self::assertSame('Architectural', SiteDisciplineApprovedDesignRevisionReader::siteDiscipline('architectural'));
        self::assertSame('Structural', SiteDisciplineApprovedDesignRevisionReader::siteDiscipline('structural'));
        // Site names pass through, and codes without an agreed Site name stay as they are so Site keeps refusing them.
        foreach (['Structural', 'Mechanical', 'mep', 'low-current', 'civil'] as $unchanged) {
            self::assertSame($unchanged, SiteDisciplineApprovedDesignRevisionReader::siteDiscipline($unchanged));
        }
    }

    public function test_site_reads_contract_work_items_and_design_revisions_under_site_names(): void
    {
        self::assertInstanceOf(SiteDisciplineApprovedDesignRevisionReader::class, app(ApprovedDesignRevisionReader::class));

        $inner = Mockery::mock(SiteContractSourceReader::class);
        $inner->shouldReceive('workItemsForSite')->with('contract', 1)->andReturn([
            $this->item('structural'),
            $this->item('mep'),
        ]);
        $inner->shouldReceive('workItemForSite')->with('contract', 'item', 1)->andReturn($this->item('architectural'));
        $reader = new SiteDisciplineContractSourceReader($inner);

        self::assertSame(['Structural', 'mep'], array_map(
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
