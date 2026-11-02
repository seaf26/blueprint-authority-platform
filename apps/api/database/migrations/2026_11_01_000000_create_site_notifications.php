<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_notifications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('recipient_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->string('category', 16);
            $table->string('title', 255);
            $table->string('target_path', 2048);
            $table->string('required_permission_id', 128);
            $table->boolean('requires_execution_appointment')->default(false);
            $table->string('discipline', 32)->nullable();
            $table->char('dedupe_key', 64)->unique();
            $table->timestampTz('read_at')->nullable();
            $table->timestampTz('occurred_at');
            $table->timestamps();

            $table->index(['recipient_customer_account_id', 'read_at', 'occurred_at'], 'site_notifications_inbox_idx');
            $table->index(['contract_id', 'category', 'occurred_at'], 'site_notifications_contract_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_notifications');
    }
};
