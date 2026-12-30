<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 378: HR part 5, overtime. Hours only, nothing about pay. The rules start empty and the company fills them; no
 * rate, limit or night time comes from the app. Never read across companies. Reasons are encrypted; the history is
 * append-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_overtime_rule_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->char('from_month', 7);
            // Clock times in Egypt. Both null: the company does not count night hours apart.
            $table->char('night_from', 5)->nullable();
            $table->char('night_to', 5)->nullable();
            // Pay of one overtime hour as a percentage of a normal hour. Null: not entered yet.
            $table->unsignedSmallInteger('day_rate')->nullable();
            $table->unsignedSmallInteger('night_rate')->nullable();
            $table->unsignedSmallInteger('rest_rate')->nullable();
            $table->unsignedSmallInteger('holiday_rate')->nullable();
            // The most overtime, in minutes. Null: the company entered no such limit.
            $table->unsignedInteger('most_day')->nullable();
            $table->unsignedInteger('most_month')->nullable();
            $table->unsignedInteger('most_year')->nullable();
            // Extra time shorter than this is left out.
            $table->unsignedSmallInteger('extra_from');
            // waiting, confirmed, refused, or replaced (a newer entry came before an answer).
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at', 6)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'state', 'from_month'], 'company_overtime_rules_lookup_index');
        });

        Schema::create('company_overtime_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->date('day');
            // before or after the working day, rest (a rest day) or holiday.
            $table->string('kind', 10);
            // Clock times in Egypt. An end that is not after the start belongs to the next day.
            $table->char('from_time', 5);
            $table->char('to_time', 5);
            $table->char('asked_from', 5);
            $table->char('asked_to', 5);
            $table->text('reason_encrypted');
            // waiting (manager), agreed, refused, withdrawn (by the person), called-off (by the manager).
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('agreed_by_account_id')->nullable();
            $table->timestamp('agreed_at')->nullable();
            // Agreed before the work began, and whether a limit was passed knowingly.
            $table->boolean('agreed_before')->default(false);
            $table->boolean('over_limit')->default(false);
            // The answer about extra time holds only for the number of minutes it was given for.
            $table->string('extra_answer', 10)->nullable();
            $table->unsignedInteger('extra_minutes')->nullable();
            $table->uuid('extra_by_account_id')->nullable();
            $table->timestamp('extra_at')->nullable();
            $table->uuid('closed_by_account_id')->nullable();
            $table->timestamp('closed_at')->nullable();
            // Why it was refused, called off or sent back, or why the extra time was refused.
            $table->text('answer_encrypted')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['person_id', 'day', 'state'], 'company_overtime_requests_person_index');
            $table->index(['company_id', 'state', 'day'], 'company_overtime_requests_company_index');
        });

        Schema::create('company_overtime_months', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->char('month', 7);
            // checked, or open again.
            $table->string('state', 10);
            // The minutes as they were when HR checked them, by kind.
            $table->json('totals');
            $table->uuid('checked_by_account_id');
            $table->timestamp('checked_at');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['person_id', 'month'], 'company_overtime_months_person_unique');
            $table->index(['company_id', 'month']);
        });

        Schema::create('company_overtime_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('request_id')->nullable()->constrained('company_overtime_requests')->restrictOnDelete();
            $table->foreignUuid('person_id')->nullable()->constrained('company_people')->restrictOnDelete();
            $table->char('month', 7)->nullable();
            $table->string('action', 30);
            // Dates, times and numbers. Never a reason in plain text.
            $table->json('details')->nullable();
            $table->text('reason_encrypted')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['request_id', 'id'], 'company_overtime_history_request_index');
            $table->index(['person_id', 'month', 'id'], 'company_overtime_history_month_index');
        });
    }

    public function down(): void
    {
        foreach (['history', 'months', 'requests', 'rule_versions'] as $table) {
            Schema::dropIfExists('company_overtime_'.$table);
        }
    }
};
