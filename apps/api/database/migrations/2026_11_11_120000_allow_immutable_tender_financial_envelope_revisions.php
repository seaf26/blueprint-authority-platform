<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
            $table->foreignUuid('revision_for_bid_id')->nullable()->after('draft_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->dropUnique('tender_financial_envelope_once_per_bidder');
            $table->dropUnique(['draft_id']);
            $table->index(['draft_id', 'created_at'], 'tender_financial_envelope_draft_history_idx');
        });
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
            $table->dropIndex('tender_financial_envelope_draft_history_idx');
            $table->unique('draft_id');
            $table->unique(['tender_package_id', 'company_id'], 'tender_financial_envelope_once_per_bidder');
            $table->dropConstrainedForeignId('revision_for_bid_id');
        });
    }
};
