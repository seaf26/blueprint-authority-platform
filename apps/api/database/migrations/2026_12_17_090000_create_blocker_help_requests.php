<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Owner decision 2026-12-17: when someone is blocked, the person who can fix it is told once a day, in working hours unless urgent. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('blocker_help_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->cascadeOnDelete();
            $table->uuid('contract_id')->nullable();
            $table->string('blocker_key', 190);
            $table->string('kind', 64);
            $table->string('subject_label', 160);
            $table->string('target_path', 300);
            $table->uuid('requester_customer_account_id');
            $table->uuid('recipient_customer_account_id');
            $table->date('sent_on');
            // Owner request 2026-12-17: reminders reach people in working hours only, unless marked urgent.
            $table->timestampTz('deliver_at');
            $table->boolean('urgent')->default(false);
            $table->boolean('chat_pending')->default(false);
            $table->timestamps();
            $table->unique(['blocker_key', 'recipient_customer_account_id', 'sent_on'], 'blocker_help_once_a_day');
            $table->index(['recipient_customer_account_id', 'deliver_at'], 'blocker_help_recipient');
            $table->index(['chat_pending', 'deliver_at'], 'blocker_help_chat_due');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('blocker_help_requests');
    }
};
