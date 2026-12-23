<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner 19 Dec 2026: before the CEO awards, the committee chair recommends a bidder with a reason and each other
 * committee attendee agrees or disagrees with a note. The CEO may still award any bid; when he differs from the
 * recommendation he must say why (kept on the Letter of Award and printed on the award report).
 * Each new recommendation is a new version; answers belong to one version.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_award_recommendations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id')->index();
            $table->uuid('session_id');
            $table->uuid('minutes_id');
            $table->unsignedInteger('version');
            $table->uuid('sealed_bid_id');
            $table->text('reason');
            $table->uuid('recommended_by_customer_account_id');
            $table->timestamp('created_at');
            $table->unique(['tender_package_id', 'version']);
        });
        Schema::create('tender_award_recommendation_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('recommendation_id');
            $table->uuid('customer_account_id');
            $table->boolean('agrees');
            $table->text('note')->nullable();
            $table->timestamp('created_at');
            $table->unique(['recommendation_id', 'customer_account_id'], 'tender_award_rec_responses_unique');
        });
        Schema::table('tender_letters_of_award', function (Blueprint $table): void {
            $table->uuid('recommendation_id')->nullable();
            $table->text('differs_reason')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tender_letters_of_award', function (Blueprint $table): void {
            $table->dropColumn(['recommendation_id', 'differs_reason']);
        });
        Schema::dropIfExists('tender_award_recommendation_responses');
        Schema::dropIfExists('tender_award_recommendations');
    }
};
