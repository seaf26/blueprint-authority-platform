<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 361 (AI job 8): the AI review of the opened bid prices for the committee chair, the owner procurement manager
 * and the owner CEO. Every "Write again" adds a version; rows are never changed. The review text quotes prices, so it
 * is encrypted at rest. Never part of the award report.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_price_reviews', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id');
            $table->uuid('opening_session_id');
            $table->unsignedInteger('version');
            $table->string('locale', 2);
            $table->uuid('requested_by_customer_account_id');
            $table->string('requested_role', 64);
            $table->longText('content_encrypted');
            $table->uuid('picked_bid_id')->nullable();
            $table->string('model', 64);
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'version'], 'tender_bid_price_review_version');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_bid_price_reviews');
    }
};
