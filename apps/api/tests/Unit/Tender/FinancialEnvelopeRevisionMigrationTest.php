<?php

namespace Tests\Unit\Tender;

use PHPUnit\Framework\TestCase;

final class FinancialEnvelopeRevisionMigrationTest extends TestCase
{
    public function test_replacement_history_index_exists_before_the_draft_unique_index_is_removed(): void
    {
        $migration = file_get_contents(dirname(__DIR__, 3).'/database/migrations/2026_11_11_120000_allow_immutable_tender_financial_envelope_revisions.php');

        self::assertIsString($migration);
        self::assertStringContainsString("Schema::hasColumn('tender_bid_draft_financial_envelopes', 'revision_for_bid_id')", $migration);
        self::assertStringContainsString('private function hasIndex(string $name): bool', $migration);
        self::assertStringContainsString("\$table->index(['draft_id', 'created_at'], 'tender_financial_envelope_draft_history_idx')", $migration);

        $historyIndex = strpos($migration, "\$table->index(['draft_id', 'created_at'], 'tender_financial_envelope_draft_history_idx')");
        $draftUniqueRemoval = strpos($migration, "dropUnique('tender_bid_draft_financial_envelopes_draft_id_unique')");
        self::assertIsInt($historyIndex);
        self::assertIsInt($draftUniqueRemoval);
        self::assertLessThan($draftUniqueRemoval, $historyIndex);
    }
}
