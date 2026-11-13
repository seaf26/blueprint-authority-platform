<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasColumn('tender_bid_draft_financial_envelopes', 'revision_for_bid_id')) {
            Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                $table->foreignUuid('revision_for_bid_id')->nullable()->after('draft_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            });
        }

        if (! $this->hasIndex('tender_financial_envelope_draft_history_idx')) {
            Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                $table->index(['draft_id', 'created_at'], 'tender_financial_envelope_draft_history_idx');
            });
        }

        if ($this->hasIndex('tender_financial_envelope_once_per_bidder')) {
            Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                $table->dropUnique('tender_financial_envelope_once_per_bidder');
            });
        }

        if ($this->hasIndex('tender_bid_draft_financial_envelopes_draft_id_unique')) {
            if ($this->hasForeignKey('tender_financial_envelope_draft_fk')) {
                Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                    $table->dropForeign('tender_financial_envelope_draft_fk');
                });
            }

            Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                $table->dropUnique('tender_bid_draft_financial_envelopes_draft_id_unique');
            });
        }

        if (! $this->hasForeignKey('tender_financial_envelope_draft_fk')) {
            Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
                $table->foreign('draft_id', 'tender_financial_envelope_draft_fk')
                    ->references('id')->on('tender_bid_drafts')->restrictOnDelete();
            });
        }
    }

    private function hasIndex(string $name): bool
    {
        foreach (Schema::getIndexes('tender_bid_draft_financial_envelopes') as $index) {
            if (($index['name'] ?? null) === $name) {
                return true;
            }
        }

        return false;
    }

    private function hasForeignKey(string $name): bool
    {
        foreach (Schema::getForeignKeys('tender_bid_draft_financial_envelopes') as $foreignKey) {
            if (($foreignKey['name'] ?? null) === $name) {
                return true;
            }
        }

        return false;
    }

    public function down(): void
    {
        $duplicateDraft = DB::table('tender_bid_draft_financial_envelopes')->select('draft_id')->groupBy('draft_id')->havingRaw('COUNT(*) > 1')->exists();
        $duplicateBidder = DB::table('tender_bid_draft_financial_envelopes')->select('tender_package_id', 'company_id')
            ->groupBy('tender_package_id', 'company_id')->havingRaw('COUNT(*) > 1')->exists();
        if ($duplicateDraft || $duplicateBidder) {
            throw new RuntimeException('Cannot restore one-envelope-per-bidder constraints while immutable financial revision envelopes exist.');
        }

        Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
            $table->dropForeign('tender_financial_envelope_draft_fk');
            $table->dropIndex('tender_financial_envelope_draft_history_idx');
            $table->unique('draft_id');
            $table->unique(['tender_package_id', 'company_id'], 'tender_financial_envelope_once_per_bidder');
            $table->foreign('draft_id', 'tender_financial_envelope_draft_fk')
                ->references('id')->on('tender_bid_drafts')->restrictOnDelete();
            $table->dropConstrainedForeignId('revision_for_bid_id');
        });
    }
};
