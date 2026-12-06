<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Stitch daily digest. Owner decision 2026-12-06: opt-in per person (off until they turn it on), counts and titles
 * only, once a day at 08:00 project time and never when there is nothing new or waiting.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('daily_digest_preferences', function (Blueprint $table): void {
            $table->foreignUuid('customer_account_id')->primary()->constrained('customer_accounts')->restrictOnDelete();
            $table->boolean('enabled');
            $table->unsignedInteger('record_version');
            $table->timestampTz('changed_at');
            $table->timestampsTz();
            $table->index(['enabled'], 'daily_digest_preferences_enabled_lookup');
        });

        // One row per person, project and local day, written before any email is queued, so a day is never sent twice.
        Schema::create('daily_digest_deliveries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->date('local_date');
            $table->string('status', 16); // queued | empty | no-email
            $table->unsignedInteger('new_notifications');
            $table->unsignedInteger('waiting_items');
            $table->timestampTz('covers_from');
            $table->timestampTz('covers_until');
            $table->timestampTz('created_at');
            $table->unique(['customer_account_id', 'project_id', 'local_date'], 'daily_digest_delivery_day_unique');
            $table->index(['customer_account_id', 'project_id', 'covers_until'], 'daily_digest_delivery_latest_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('daily_digest_deliveries');
        Schema::dropIfExists('daily_digest_preferences');
    }
};
