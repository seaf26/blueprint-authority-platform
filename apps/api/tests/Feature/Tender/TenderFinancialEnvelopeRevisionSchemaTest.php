<?php

namespace Tests\Feature\Tender;

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class TenderFinancialEnvelopeRevisionSchemaTest extends TestCase
{
    use RefreshDatabase;

    public function test_revision_history_replaces_draft_unique_index_without_losing_its_foreign_key(): void
    {
        $table = 'tender_bid_draft_financial_envelopes';
        $indexes = array_column(Schema::getIndexes($table), 'name');
        $foreignKeys = Schema::getForeignKeys($table);
        $draftForeignKey = collect($foreignKeys)->first(fn (array $foreignKey): bool => ($foreignKey['name'] ?? null) === 'tender_financial_envelope_draft_fk');

        $this->assertContains('tender_financial_envelope_draft_history_idx', $indexes);
        $this->assertNotContains('tender_bid_draft_financial_envelopes_draft_id_unique', $indexes);
        $this->assertNotNull($draftForeignKey);
        $this->assertSame(['draft_id'], $draftForeignKey['columns']);
        $this->assertSame('tender_bid_drafts', $draftForeignKey['foreign_table']);
        $this->assertSame(['id'], $draftForeignKey['foreign_columns']);
    }

    public function test_retry_restores_the_draft_foreign_key_after_partial_ddl(): void
    {
        Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
            $table->dropForeign('tender_financial_envelope_draft_fk');
        });

        $migration = require database_path('migrations/2026_11_11_120000_allow_immutable_tender_financial_envelope_revisions.php');
        $migration->up();

        $foreignKeys = Schema::getForeignKeys('tender_bid_draft_financial_envelopes');
        $draftForeignKey = collect($foreignKeys)->first(fn (array $foreignKey): bool => ($foreignKey['name'] ?? null) === 'tender_financial_envelope_draft_fk');

        $this->assertNotNull($draftForeignKey);
        $this->assertSame(['draft_id'], $draftForeignKey['columns']);
        $this->assertSame('tender_bid_drafts', $draftForeignKey['foreign_table']);
        $this->assertSame(['id'], $draftForeignKey['foreign_columns']);
    }
}
