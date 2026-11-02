<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bidder_clarification_quarantine_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique();
            $table->uuid('quarantine_id')->unique('tbcqa_quarantine_unique');
            $table->foreign('quarantine_id', 'tbcqa_quarantine_fk')->references('id')->on('tender_bidder_clarification_quarantines')->restrictOnDelete();
            $table->string('action', 64);
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['action', 'occurred_at'], 'tbcqa_action_time_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_bidder_clarification_quarantine_audits');
    }
};
