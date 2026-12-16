<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Navbar notifications (owner request 2026-12-16). Items that are read straight from the record they describe,
 * such as "you were added to a project", keep only the person's read mark here. Project notices keep theirs in
 * project_notifications.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('account_notification_reads', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('item_key', 80);
            $table->timestampTz('read_at');
            $table->timestampsTz();
            $table->unique(['customer_account_id', 'item_key'], 'account_notification_reads_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('account_notification_reads');
    }
};
