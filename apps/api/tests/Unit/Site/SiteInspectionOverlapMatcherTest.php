<?php

namespace Tests\Unit\Site;

use App\Modules\Site\Services\SiteInspectionOverlapMatcher;
use PHPUnit\Framework\TestCase;

final class SiteInspectionOverlapMatcherTest extends TestCase
{
    public function test_it_treats_shared_endpoints_as_overlapping_and_orders_the_pair_stably(): void
    {
        $matcher = new SiteInspectionOverlapMatcher();

        $result = $matcher->find([
            $this->item('00000000-0000-4000-8000-000000000002', 'company-a', 'A1', '2026-11-10', '2026-11-12'),
            $this->item('00000000-0000-4000-8000-000000000001', 'company-b', 'A1', '2026-11-12', '2026-11-15'),
        ]);

        self::assertCount(1, $result);
        self::assertSame('A1', $result[0]['locationGrid']);
        self::assertSame([
            '00000000-0000-4000-8000-000000000001',
            '00000000-0000-4000-8000-000000000002',
        ], array_column(array_column($result[0]['inspections'], 'inspectionRef'), 'recordId'));
    }

    public function test_it_excludes_same_company_different_location_and_nonintersecting_windows(): void
    {
        $matcher = new SiteInspectionOverlapMatcher();

        $result = $matcher->find([
            $this->item('00000000-0000-4000-8000-000000000011', 'company-a', 'A1', '2026-11-10', '2026-11-15'),
            $this->item('00000000-0000-4000-8000-000000000012', 'company-a', 'A1', '2026-11-10', '2026-11-15'),
            $this->item('00000000-0000-4000-8000-000000000013', 'company-b', 'B2', '2026-11-10', '2026-11-15'),
            $this->item('00000000-0000-4000-8000-000000000014', 'company-b', 'A1', '2026-11-16', '2026-11-18'),
        ]);

        self::assertSame([], $result);
    }

    /** @return array<string, mixed> */
    private function item(string $id, string $companyId, string $location, string $start, string $end): array
    {
        return [
            'inspectionRef' => ['recordType' => 'inspection-request', 'recordId' => $id, 'businessVersion' => 1],
            'contractId' => '00000000-0000-4000-8000-000000000099',
            'contractBusinessVersion' => 1,
            'contractorCompanyId' => $companyId,
            'state' => 'submitted',
            'locationGrid' => $location,
            'inspectionWindow' => ['startDate' => $start, 'endDate' => $end],
            'submittedAt' => '2026-11-10T08:00:00.000000Z',
        ];
    }
}
