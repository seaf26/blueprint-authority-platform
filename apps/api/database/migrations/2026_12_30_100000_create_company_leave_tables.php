<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 377: HR part 4, leave. Nothing about pay, and no leave type or number of days comes from the app: these tables
 * start empty and the company fills them. Never read across companies. Reasons are encrypted; the paper is an encrypted
 * file on the private disk. Day entries and the history are append-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_leave_types', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('company_leave_type_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('type_id')->constrained('company_leave_types')->restrictOnDelete();
            $table->string('name_ar', 80)->nullable();
            $table->string('name_en', 80)->nullable();
            // Null: the company set no yearly amount for this type.
            $table->unsignedSmallInteger('days_per_year')->nullable();
            // Days of the week that are not counted, 0 (Sunday) to 6 (Saturday). An empty list: every day counts.
            $table->json('uncounted_weekdays');
            $table->boolean('asks_paper');
            $table->boolean('is_offered');
            $table->unsignedSmallInteger('from_year');
            // waiting, confirmed, refused, or replaced (a newer entry came before an answer).
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at', 6)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'state', 'type_id', 'from_year'], 'company_leave_type_versions_lookup_index');
        });

        Schema::create('company_leave_managers', function (Blueprint $table): void {
            $table->foreignUuid('person_id')->primary()->constrained('company_people')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('manager_person_id')->constrained('company_people')->restrictOnDelete();
            $table->uuid('set_by_account_id');
            $table->timestamps();
        });

        Schema::create('company_leave_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->foreignUuid('type_id')->constrained('company_leave_types')->restrictOnDelete();
            $table->foreignUuid('type_version_id')->constrained('company_leave_type_versions')->restrictOnDelete();
            $table->unsignedSmallInteger('year');
            $table->date('first_day');
            $table->date('last_day');
            // The last day that was asked for; last_day moves when the leave ends early.
            $table->date('asked_last_day');
            // Days taken from the balance. Counted by the app at first, settled by HR.
            $table->unsignedSmallInteger('days');
            $table->text('reason_encrypted')->nullable();
            $table->foreignUuid('cover_person_id')->nullable()->constrained('company_people')->restrictOnDelete();
            // waiting (manager), agreed (waits for HR), approved, refused, withdrawn (by the person), cancelled (by HR).
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('agreed_by_account_id')->nullable();
            $table->timestamp('agreed_at')->nullable();
            $table->uuid('confirmed_by_account_id')->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->uuid('closed_by_account_id')->nullable();
            $table->timestamp('closed_at')->nullable();
            // Why it was refused, cancelled or ended early.
            $table->text('answer_encrypted')->nullable();
            $table->uuid('paper_id')->nullable()->unique();
            $table->string('paper_name', 200)->nullable();
            $table->string('paper_media_type', 40)->nullable();
            $table->char('paper_sha256', 64)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['person_id', 'year', 'state'], 'company_leave_requests_person_index');
            $table->index(['company_id', 'state', 'first_day', 'last_day'], 'company_leave_requests_company_index');
        });

        Schema::create('company_leave_day_entries', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->foreignUuid('type_id')->constrained('company_leave_types')->restrictOnDelete();
            $table->unsignedSmallInteger('year');
            // set: the person's days for the year. add: days added, or taken off when negative.
            $table->string('kind', 5);
            $table->decimal('days', 5, 1);
            $table->text('reason_encrypted');
            $table->uuid('entered_by_account_id');
            $table->timestamp('entered_at');
            $table->index(['person_id', 'type_id', 'year', 'id'], 'company_leave_day_entries_person_index');
        });

        Schema::create('company_leave_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('request_id')->nullable()->constrained('company_leave_requests')->restrictOnDelete();
            $table->foreignUuid('person_id')->nullable()->constrained('company_people')->restrictOnDelete();
            $table->foreignUuid('type_id')->nullable()->constrained('company_leave_types')->restrictOnDelete();
            $table->string('action', 30);
            // Dates, numbers and identifiers. Never a reason in plain text.
            $table->json('details')->nullable();
            $table->text('reason_encrypted')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['request_id', 'id'], 'company_leave_history_request_index');
        });
    }

    public function down(): void
    {
        foreach (['history', 'day_entries', 'requests', 'managers', 'type_versions', 'types'] as $table) {
            Schema::dropIfExists('company_leave_'.$table);
        }
    }
};
