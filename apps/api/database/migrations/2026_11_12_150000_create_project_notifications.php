<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_notifications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('recipient_customer_account_id')->constrained('customer_accounts', 'id', 'pn_recipient_fk')->restrictOnDelete();
            $table->string('source_type', 80);
            $table->uuid('source_record_id');
            $table->unsignedInteger('source_business_version');
            $table->uuid('source_event_id');
            $table->char('dedupe_key', 64);
            $table->timestampTz('read_at')->nullable();
            $table->timestampTz('occurred_at');
            $table->timestampsTz();
            $table->unique(['dedupe_key'], 'project_notifications_dedupe_unique');
            $table->unique(['source_event_id', 'recipient_customer_account_id'], 'project_notification_event_recipient_unique');
            $table->index(['project_id', 'recipient_customer_account_id', 'occurred_at'], 'project_notification_inbox_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('project_notifications');
    }
};
