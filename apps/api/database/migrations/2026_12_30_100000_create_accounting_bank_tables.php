<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 384: bank matching and cheques. Amounts are whole piastres; money out of the bank is negative. The bank's file is
 * never kept, and no account number: a name and at most four digits. No triggers: the live database refuses them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('accounting_bill_payments', function (Blueprint $table): void {
            $table->date('due_on')->nullable()->after('paid_on'); // a cheque with a later date
            $table->index(['company_id', 'method'], 'acc_payment_method_ix');
        });

        Schema::create('accounting_bank_settings', function (Blueprint $table): void {
            $table->uuid('company_id')->primary();
            $table->string('bank_name', 60)->nullable();
            $table->char('last_digits', 4)->nullable();
            $table->bigInteger('opening_minor'); // the bank account in the company's own books before the start date
            $table->uuid('updated_by_account_id');
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
        });

        // In the old books before the start date, but not at the bank yet.
        Schema::create('accounting_bank_opening_items', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id')->index('acc_bank_opening_ix');
            $table->date('item_date');
            $table->string('party', 160);
            $table->string('reference', 80)->nullable();
            $table->bigInteger('amount_minor');
            $table->timestamps();
        });

        Schema::create('accounting_bank_statements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->date('from_date');
            $table->date('to_date');
            $table->bigInteger('opening_minor');
            $table->bigInteger('closing_minor');
            $table->string('state', 10); // matching | waiting | confirmed
            $table->uuid('imported_by_account_id');
            $table->uuid('sent_by_account_id')->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->string('decision_reason', 300)->nullable();
            $table->json('confirmed_figures')->nullable(); // what the confirmer saw
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['company_id', 'to_date'], 'acc_bank_statement_day_uq');
        });

        Schema::create('accounting_bank_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('statement_id')->constrained('accounting_bank_statements')->restrictOnDelete();
            $table->uuid('company_id');
            $table->unsignedSmallInteger('line_number');
            $table->date('line_date');
            $table->string('description', 300)->nullable();
            $table->string('reference', 80)->nullable();
            $table->bigInteger('amount_minor');
            $table->char('line_key', 64); // the same bank line in any other file has the same key
            $table->foreignUuid('account_id')->nullable()->constrained('accounting_accounts')->restrictOnDelete();
            $table->string('note', 160)->nullable();
            $table->uuid('answered_by_account_id')->nullable();
            $table->unique(['company_id', 'line_key'], 'acc_bank_line_once_uq');
            $table->index(['statement_id', 'line_number'], 'acc_bank_line_order_ix');
        });

        Schema::create('accounting_bank_matches', function (Blueprint $table): void {
            $table->id();
            $table->uuid('company_id');
            $table->foreignUuid('statement_id')->constrained('accounting_bank_statements')->restrictOnDelete();
            $table->foreignUuid('line_id')->constrained('accounting_bank_lines')->restrictOnDelete();
            $table->string('book_key', 80); // the source key of the entry, or opening:<id>
            $table->bigInteger('amount_minor');
            $table->timestamp('created_at');
            $table->unique(['company_id', 'book_key'], 'acc_bank_match_once_uq');
        });
    }

    public function down(): void
    {
        foreach (['matches', 'lines', 'statements', 'opening_items', 'settings'] as $table) {
            Schema::dropIfExists('accounting_bank_'.$table);
        }
        Schema::table('accounting_bill_payments', function (Blueprint $table): void {
            $table->dropIndex('acc_payment_method_ix');
            $table->dropColumn('due_on');
        });
    }
};
