<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 347 phase 5: when site work kept on a phone without signal was saved there. The server's own arrival time on
 * the record stays the official time (owner decision 9 Dec 2026); this is shown beside it as "saved on site at".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_saved_on_site_times', function (Blueprint $table): void {
            $table->string('record_type', 32);
            $table->uuid('record_id');
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->timestampTz('saved_on_site_at');
            $table->timestampTz('arrived_at');
            $table->uuid('recorded_by_customer_account_id');
            $table->timestampTz('recorded_at');
            $table->primary(['record_type', 'record_id']);
            $table->index(['contract_id', 'record_type'], 'site_saved_on_site_contract_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_saved_on_site_times');
    }
};
