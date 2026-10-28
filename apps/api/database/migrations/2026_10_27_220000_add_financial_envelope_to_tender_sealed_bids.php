<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_sealed_bids', function (Blueprint $table): void {
            $table->uuid('financial_envelope_id')->nullable()->unique('tender_sealed_bid_financial_envelope_unique')->after('registration_id');
            $table->foreign('financial_envelope_id', 'tender_sealed_bid_financial_envelope_fk')
                ->references('id')->on('tender_bid_draft_financial_envelopes')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tender_sealed_bids', function (Blueprint $table): void {
            $table->dropForeign('tender_sealed_bid_financial_envelope_fk');
            $table->dropUnique('tender_sealed_bid_financial_envelope_unique');
            $table->dropColumn('financial_envelope_id');
        });
    }
};
