<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_project_notification_delivery_attempts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id');
            $table->uuid('source_event_id')->nullable();
            $table->uuid('recipient_customer_account_id')->nullable();
            $table->uuid('contract_id')->nullable();
            $table->unsignedInteger('attempt_number');
            $table->string('outcome', 24);
            $table->string('failure_code', 64)->nullable();
            $table->timestampTz('recorded_at');
            $table->timestampTz('created_at');
            $table->index('event_id', 'site_project_notice_attempt_event_idx');
            $table->index('recipient_customer_account_id', 'site_project_notice_attempt_recipient_idx');
            $table->index('contract_id', 'site_project_notice_attempt_contract_idx');
            $table->unique(['event_id', 'attempt_number'], 'site_project_notice_attempt_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_project_notification_delivery_attempts');
    }
};
