<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 379: HR part 6, loans and advances. A record of what was agreed, paid and taken back; the app moves no money. The
 * most that may be taken from a salary starts empty and the company fills it. Never read across companies. Reasons and
 * the monthly pay are encrypted; the history is append-only.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_loan_rule_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            // The most that may be taken from one month's salary: hundredths of a percent of the pay, an amount, or both.
            $table->unsignedSmallInteger('most_share')->nullable();
            $table->unsignedBigInteger('most_minor')->nullable();
            // waiting, confirmed, refused, or replaced (a newer entry came before an answer).
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at', 6)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'state', 'decided_at'], 'company_loan_rules_lookup_index');
        });

        Schema::create('company_loans', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('person_id')->constrained('company_people')->restrictOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->unsignedSmallInteger('asked_months');
            $table->unsignedSmallInteger('months');
            // Entered when HR checks. Moves forward if the money is approved or paid later than planned.
            $table->char('first_month', 7)->nullable();
            // The monthly pay the limit was counted on, only when the company's limit is a share of it.
            $table->text('pay_encrypted')->nullable();
            $table->text('reason_encrypted')->nullable();
            // asked (HR), checked (director), approved (to be paid), running, closed, refused, withdrawn.
            $table->string('state', 10);
            $table->uuid('entered_by_account_id');
            $table->uuid('checked_by_account_id')->nullable();
            $table->timestamp('checked_at')->nullable();
            $table->uuid('approved_by_account_id')->nullable();
            $table->timestamp('approved_at')->nullable();
            $table->date('paid_on')->nullable();
            $table->uuid('paid_by_account_id')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            // Why it was refused or sent back.
            $table->text('answer_encrypted')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['person_id', 'state']);
            $table->index(['company_id', 'state']);
        });

        Schema::create('company_loan_repayments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('loan_id')->constrained('company_loans')->restrictOnDelete();
            // salary (taken from a month's salary), skipped (nothing taken that month), hand (paid back directly).
            $table->string('kind', 10);
            $table->char('month', 7)->nullable();
            $table->date('day')->nullable();
            $table->unsignedBigInteger('amount_minor');
            $table->text('reason_encrypted')->nullable();
            $table->uuid('entered_by_account_id');
            // A wrong entry stays readable and stops counting.
            $table->uuid('taken_out_by_account_id')->nullable();
            $table->timestamp('taken_out_at')->nullable();
            $table->timestamps();
            $table->index(['loan_id', 'taken_out_at']);
        });

        Schema::create('company_loan_history', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('loan_id')->nullable()->constrained('company_loans')->restrictOnDelete();
            $table->string('action', 30);
            // Dates, months and amounts of the loan. Never a reason or the monthly pay.
            $table->json('details')->nullable();
            $table->text('reason_encrypted')->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at', 6);
            $table->index(['loan_id', 'id']);
        });
    }

    public function down(): void
    {
        foreach (['company_loan_history', 'company_loan_repayments', 'company_loans', 'company_loan_rule_versions'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
