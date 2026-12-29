<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 373: HR part 3, daily-paid workers. Days are counted here and nothing is paid. Never read across companies.
 * Phones and ID numbers are encrypted; the history is append-only and never holds either of them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_worker_trades', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            // The starter set's own code; null for a trade the company added.
            $table->string('code', 30)->nullable();
            $table->string('name_ar', 80)->nullable();
            $table->string('name_en', 80)->nullable();
            $table->unsignedSmallInteger('position');
            $table->uuid('created_by_account_id')->nullable();
            $table->timestamps();
            $table->unique(['company_id', 'code'], 'company_worker_trades_code_unique');
        });

        Schema::create('company_workers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('name', 160);
            $table->foreignUuid('trade_id')->constrained('company_worker_trades')->restrictOnDelete();
            $table->text('phone_encrypted')->nullable();
            $table->text('id_number_encrypted')->nullable();
            // A keyed fingerprint: tells that a number is already on the list without holding the number.
            $table->char('id_number_hash', 64)->nullable();
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->timestamps();
            $table->unique(['company_id', 'id_number_hash'], 'company_workers_id_number_unique');
            $table->index(['company_id', 'name']);
        });

        Schema::create('company_worker_sites', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('worker_id')->constrained('company_workers')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->boolean('is_listed');
            $table->timestamps();
            $table->unique(['worker_id', 'project_id'], 'company_worker_sites_worker_project_unique');
            $table->index(['company_id', 'project_id', 'is_listed'], 'company_worker_sites_list_index');
        });

        Schema::create('company_worker_subcontractors', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('name', 160);
            $table->uuid('created_by_account_id');
            $table->timestamps();
            $table->unique(['company_id', 'name'], 'company_worker_subcontractors_name_unique');
        });

        Schema::create('company_worker_days', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->date('day');
            // open, returned (sent back with a note) or approved. A later payment part reads approved days only.
            $table->string('state', 10);
            $table->text('note_encrypted')->nullable();
            $table->uuid('returned_by_account_id')->nullable();
            $table->timestamp('returned_at')->nullable();
            $table->uuid('approved_by_account_id')->nullable();
            $table->timestamp('approved_at')->nullable();
            // Moves on with every change, so that an approval is always of the sheet the approver saw. 0: nothing yet.
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['company_id', 'project_id', 'day'], 'company_worker_days_place_unique');
            $table->index(['company_id', 'state', 'day'], 'company_worker_days_state_index');
        });

        Schema::create('company_worker_ticks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('worker_day_id')->constrained('company_worker_days')->restrictOnDelete();
            $table->foreignUuid('worker_id')->constrained('company_workers')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->date('day');
            // The trade the person worked as on that day.
            $table->foreignUuid('trade_id')->constrained('company_worker_trades')->restrictOnDelete();
            $table->boolean('came');
            $table->timestamp('saved_on_phone_at')->nullable();
            $table->timestamp('received_at');
            $table->uuid('marked_by_account_id');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            // On one sheet once. The same person on two sheets of one day is allowed, and warned about.
            $table->unique(['worker_day_id', 'worker_id'], 'company_worker_ticks_day_worker_unique');
            $table->index(['company_id', 'day', 'came'], 'company_worker_ticks_company_day_index');
            $table->index(['worker_id', 'day'], 'company_worker_ticks_worker_day_index');
        });

        Schema::create('company_worker_counts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('worker_day_id')->constrained('company_worker_days')->restrictOnDelete();
            $table->foreignUuid('subcontractor_id')->constrained('company_worker_subcontractors')->restrictOnDelete();
            $table->foreignUuid('trade_id')->constrained('company_worker_trades')->restrictOnDelete();
            $table->unsignedInteger('headcount');
            $table->timestamp('saved_on_phone_at')->nullable();
            $table->timestamp('received_at');
            $table->uuid('marked_by_account_id');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['worker_day_id', 'subcontractor_id', 'trade_id'], 'company_worker_counts_line_unique');
        });

        Schema::create('company_worker_rates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('trade_id')->constrained('company_worker_trades')->restrictOnDelete();
            // Egyptian pounds for one day.
            $table->decimal('amount', 10, 2);
            $table->date('effective_from');
            // waiting, approved, refused or replaced (a newer suggestion came before an answer).
            $table->string('state', 10);
            $table->uuid('suggested_by_account_id');
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at', 6)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'state', 'trade_id', 'effective_from'], 'company_worker_rates_lookup_index');
        });

        Schema::create('company_worker_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('worker_day_id')->nullable()->constrained('company_worker_days')->restrictOnDelete();
            $table->foreignUuid('worker_id')->nullable()->constrained('company_workers')->restrictOnDelete();
            $table->string('action', 30);
            // Identifiers, counts and names of fields. Never a phone or an ID number.
            $table->json('details')->nullable();
            $table->text('reason_encrypted')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['worker_day_id', 'action', 'actor_account_id'], 'company_worker_history_day_index');
            $table->index(['worker_id', 'id'], 'company_worker_history_worker_index');
        });
    }

    public function down(): void
    {
        foreach (['history', 'rates', 'counts', 'ticks', 'days', 'subcontractors', 'sites'] as $table) {
            Schema::dropIfExists('company_worker_'.$table);
        }
        Schema::dropIfExists('company_workers');
        Schema::dropIfExists('company_worker_trades');
    }
};
