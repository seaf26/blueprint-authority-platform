<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('in_app_notification_delivery_attempts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id');
            $table->uuid('recipient_customer_account_id')->nullable();
            $table->uuid('contract_id')->nullable();
            $table->unsignedInteger('attempt_number');
            $table->string('outcome', 24);
            $table->string('failure_code', 64)->nullable();
            $table->timestampTz('recorded_at');
            $table->timestampTz('created_at');
            $table->index('event_id', 'in_app_notification_event_idx');
            $table->index('recipient_customer_account_id', 'in_app_notification_recipient_idx');
            $table->index('contract_id', 'in_app_notification_contract_idx');
            $table->unique(['event_id', 'attempt_number'], 'in_app_notification_delivery_attempt_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('in_app_notification_delivery_attempts');
    }
};
