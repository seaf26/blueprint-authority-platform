<?php

namespace Tests\Feature\Site;

use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

final class ContractorDrawingSeriesMigrationTest extends TestCase
{
    use DatabaseMigrations;

    protected function tearDown(): void
    {
        try {
            parent::tearDown();
        } finally {
            // DatabaseMigrations rolls its schema back after this test. Force
            // later RefreshDatabase tests to rebuild instead of trusting the
            // stale process-wide migrated flag.
            RefreshDatabaseState::$migrated = false;
        }
    }

    public function test_series_migration_backfills_duplicate_legacy_drawing_numbers_as_one_ordered_series(): void
    {
        $disputeMigration = require database_path('migrations/2026_11_11_110000_create_site_contractor_drawing_disputes.php');
        $reviewMigration = require database_path('migrations/2026_10_28_090100_create_site_contractor_drawing_reviews.php');
        $seriesMigration = require database_path('migrations/2026_10_28_090000_add_site_drawing_revision_series.php');

        $disputesDropped = false;
        $reviewDropped = false;
        $seriesDropped = false;

        try {
            // Later Site migrations reference the review table. Roll them back in
            // dependency order so a failed migration exercise cannot poison the
            // shared RefreshDatabase schema for every test that follows.
            $disputeMigration->down();
            $disputesDropped = true;
            $reviewMigration->down();
            $reviewDropped = true;
            $seriesMigration->down();
            $seriesDropped = true;

            DB::statement('SET FOREIGN_KEY_CHECKS=0');
            DB::table('site_contractor_drawings')->insert([
                $this->legacyDrawing('86000000-0000-0000-0000-000000000001', '2026-10-26 10:00:00'),
                $this->legacyDrawing('86000000-0000-0000-0000-000000000002', '2026-10-26 10:01:00'),
            ]);
            DB::statement('SET FOREIGN_KEY_CHECKS=1');

            $seriesMigration->up();
            $seriesDropped = false;

            self::assertSame(
                '86000000-0000-0000-0000-000000000001',
                DB::table('site_contractor_drawings')->where('id', '86000000-0000-0000-0000-000000000001')->value('series_id'),
            );
            self::assertSame(
                [1, 2],
                DB::table('site_contractor_drawings')->orderBy('submitted_at')->pluck('series_revision')->map(static fn (mixed $revision): int => (int) $revision)->all(),
            );
        } finally {
            DB::statement('SET FOREIGN_KEY_CHECKS=1');
            if ($seriesDropped) {
                $seriesMigration->up();
            }
            if ($reviewDropped) {
                $reviewMigration->up();
            }
            if ($disputesDropped) {
                $disputeMigration->up();
            }
        }
    }

    /** @return array<string, mixed> */
    private function legacyDrawing(string $id, string $submittedAt): array
    {
        return [
            'id' => $id,
            'project_id' => '75000000-0000-0000-0000-000000000001',
            'contract_id' => '76000000-0000-0000-0000-000000000001',
            'contract_business_version' => 1,
            'contractor_company_id' => '55000000-0000-0000-0000-000000000002',
            'design_drawing_id' => '81000000-0000-0000-0000-000000000001',
            'design_revision_id' => '82000000-0000-0000-0000-000000000001',
            'design_revision_business_version' => 1,
            'design_file_version_id' => '83000000-0000-0000-0000-000000000001',
            'file_version_id' => '84000000-0000-0000-0000-000000000001',
            'evidence_ref' => json_encode(['legacy' => true], JSON_THROW_ON_ERROR),
            'discipline' => 'Structural',
            'drawing_number' => 'SD-01',
            'title' => 'Legacy drawing',
            'status' => 'submitted',
            'submitted_by_customer_account_id' => '65000000-0000-0000-0000-000000000001',
            'reviewed_by_customer_account_id' => null,
            'review_reason' => null,
            'submitted_at' => $submittedAt,
            'reviewed_at' => null,
            'business_version' => 1,
            'record_version' => 1,
            'created_at' => $submittedAt,
            'updated_at' => $submittedAt,
        ];
    }
}
