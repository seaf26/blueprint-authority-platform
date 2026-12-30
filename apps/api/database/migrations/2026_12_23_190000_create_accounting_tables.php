<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 370: a contractor company's own accounting, parts 1 to 6. All amounts are whole piastres. place_id is a contract
 * id, an outside project id, or null for the head office. No triggers: the live database refuses them.
 */
return new class extends Migration
{
    private const TABLES = [
        'accounting_events', 'accounting_files', 'accounting_petty_moves', 'accounting_floats', 'accounting_budgets', 'accounting_certificate_splits',
        'accounting_outside_receipts', 'accounting_outside_certificates', 'accounting_outside_projects', 'accounting_bill_payments', 'accounting_bill_lines',
        'accounting_bills', 'accounting_entry_lines', 'accounting_entries', 'accounting_exports', 'accounting_accounts', 'accounting_settings',
    ];

    public function up(): void
    {
        Schema::create('accounting_settings', function (Blueprint $table): void {
            $table->uuid('company_id')->primary();
            $table->date('start_date');
            $table->unsignedBigInteger('director_limit_minor')->nullable(); // null: the Director approves every bill
            $table->timestamp('list_approved_at')->nullable(); // cleared by any change to the accounts list
            $table->uuid('list_approved_by')->nullable();
            $table->uuid('list_changed_by');
            $table->unsignedInteger('list_version')->default(1);
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
        });

        Schema::create('accounting_accounts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('account_key', 32)->nullable(); // set for the accounts the app itself posts to
            $table->string('group_name', 8); // own | owe | income | cost
            $table->string('cost_line', 16)->nullable();
            $table->string('name_ar', 160);
            $table->string('name_en', 160);
            $table->string('code', 40)->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedSmallInteger('sort_order');
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['company_id', 'account_key'], 'acc_account_key_uq');
            $table->index(['company_id', 'sort_order'], 'acc_account_list_ix');
        });

        Schema::create('accounting_exports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->unsignedInteger('file_number');
            $table->char('month', 7);
            $table->unsignedInteger('entry_count');
            $table->unsignedBigInteger('total_minor');
            $table->uuid('made_by_account_id');
            $table->timestamp('made_at');
            $table->timestamp('imported_at')->nullable();
            $table->uuid('imported_by_account_id')->nullable();
            $table->unique(['company_id', 'file_number'], 'acc_export_number_uq');
        });

        Schema::create('accounting_entries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('place_id')->nullable();
            $table->date('entry_date');
            $table->string('kind', 24);
            $table->string('source_key', 80);
            $table->string('reference', 80)->nullable();
            $table->string('party', 160)->nullable();
            $table->foreignUuid('export_id')->nullable()->constrained('accounting_exports')->restrictOnDelete();
            $table->timestamp('created_at');
            $table->unique(['company_id', 'source_key'], 'acc_entry_source_uq');
            $table->index(['company_id', 'export_id', 'entry_date'], 'acc_entry_file_ix');
        });

        Schema::create('accounting_entry_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('entry_id')->constrained('accounting_entries')->restrictOnDelete();
            $table->uuid('company_id');
            $table->uuid('place_id')->nullable();
            $table->foreignUuid('account_id')->constrained('accounting_accounts')->restrictOnDelete();
            $table->unsignedBigInteger('debit_minor');
            $table->unsignedBigInteger('credit_minor');
            // Copied when the file is made, so the same file can be downloaded again after the list changes.
            $table->string('sent_code', 40)->nullable();
            $table->string('sent_name_ar', 160)->nullable();
            $table->string('sent_name_en', 160)->nullable();
            $table->index(['company_id', 'place_id', 'account_id'], 'acc_line_cost_ix');
        });

        Schema::create('accounting_outside_projects', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id')->index('acc_outside_company_ix');
            $table->string('name', 160);
            $table->string('client_name', 160);
            $table->unsignedBigInteger('contract_value_minor')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
        });

        Schema::create('accounting_bills', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('place_id')->nullable();
            $table->string('kind', 10); // supplier | wages
            $table->string('state', 12); // draft | waiting | sent-back | approved | cancelled
            $table->string('supplier_name', 160)->nullable();
            $table->string('supplier_key', 160)->nullable();
            $table->string('tax_number', 40)->nullable();
            $table->string('bill_number', 60)->nullable();
            $table->string('number_key', 60)->nullable();
            $table->date('bill_date');
            $table->date('due_date');
            $table->unsignedBigInteger('net_minor');
            $table->unsignedBigInteger('vat_minor');
            $table->unsignedBigInteger('deduction_minor');
            $table->unsignedBigInteger('payable_minor');
            $table->boolean('as_ordered')->default(false);
            $table->boolean('has_arrived')->default(false);
            $table->string('check_note', 300)->nullable();
            $table->string('decision_reason', 300)->nullable();
            $table->uuid('entered_by_account_id');
            $table->timestamp('sent_at')->nullable();
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->index(['company_id', 'state', 'due_date'], 'acc_bill_list_ix');
            $table->index(['company_id', 'supplier_key', 'number_key'], 'acc_bill_number_ix');
        });

        Schema::create('accounting_bill_lines', function (Blueprint $table): void {
            $table->id();
            $table->foreignUuid('bill_id')->constrained('accounting_bills')->restrictOnDelete();
            $table->foreignUuid('account_id')->constrained('accounting_accounts')->restrictOnDelete();
            $table->string('description', 200);
            $table->unsignedBigInteger('amount_minor');
        });

        Schema::create('accounting_bill_payments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('bill_id')->constrained('accounting_bills')->restrictOnDelete();
            $table->uuid('company_id');
            $table->date('paid_on');
            $table->unsignedBigInteger('amount_minor');
            $table->string('method', 10); // transfer | cheque
            $table->string('reference', 80)->nullable();
            $table->uuid('entered_by_account_id');
            $table->timestamp('cancelled_at')->nullable();
            $table->string('cancel_reason', 300)->nullable();
            $table->timestamps();
        });

        Schema::create('accounting_outside_certificates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->foreignUuid('place_id')->constrained('accounting_outside_projects')->restrictOnDelete();
            $table->string('certificate_number', 60);
            $table->date('approved_on');
            $table->date('due_date')->nullable();
            $table->unsignedBigInteger('approved_minor');
            $table->unsignedBigInteger('work_minor');
            $table->unsignedBigInteger('vat_minor');
            $table->unsignedBigInteger('retention_minor');
            $table->unsignedBigInteger('advance_minor');
            $table->unsignedBigInteger('deduction_minor');
            $table->uuid('entered_by_account_id');
            $table->timestamp('cancelled_at')->nullable();
            $table->string('cancel_reason', 300)->nullable();
            $table->timestamps();
            $table->index(['company_id', 'place_id'], 'acc_outside_cert_ix');
        });

        Schema::create('accounting_outside_receipts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('certificate_id')->constrained('accounting_outside_certificates')->restrictOnDelete();
            $table->uuid('company_id');
            $table->date('received_on');
            $table->unsignedBigInteger('amount_minor');
            $table->string('reference', 80)->nullable();
            $table->uuid('entered_by_account_id');
            $table->timestamps();
        });

        // The parts of a certificate approved in the app, typed by the Accountant when the app cannot work them out.
        Schema::create('accounting_certificate_splits', function (Blueprint $table): void {
            $table->uuid('claim_id')->primary();
            $table->uuid('company_id')->index('acc_split_company_ix');
            $table->unsignedBigInteger('work_minor');
            $table->unsignedBigInteger('vat_minor');
            $table->unsignedBigInteger('retention_minor');
            $table->unsignedBigInteger('advance_minor');
            $table->unsignedBigInteger('deduction_minor');
            $table->unsignedInteger('record_version')->default(1);
            $table->uuid('updated_by_account_id');
            $table->timestamps();
        });

        Schema::create('accounting_budgets', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('place_id');
            $table->unsignedInteger('version_number');
            $table->string('state', 12); // waiting | approved | sent-back
            $table->json('amounts'); // cost line => {budget, before}
            $table->string('note', 300)->nullable();
            $table->string('decision_reason', 300)->nullable();
            $table->uuid('written_by_account_id');
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->timestamps();
            $table->unique(['company_id', 'place_id', 'version_number'], 'acc_budget_version_uq');
        });

        Schema::create('accounting_floats', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('place_id');
            $table->uuid('holder_account_id');
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['place_id', 'holder_account_id'], 'acc_float_holder_uq');
            $table->index('company_id', 'acc_float_company_ix');
        });

        Schema::create('accounting_petty_moves', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('float_id')->constrained('accounting_floats')->restrictOnDelete();
            $table->uuid('company_id');
            $table->unsignedInteger('move_number');
            $table->string('kind', 8); // top-up | return | receipt | count
            $table->string('state', 10); // waiting | done | refused
            $table->date('moved_on');
            $table->unsignedBigInteger('amount_minor');
            $table->bigInteger('expected_minor')->nullable(); // for a count: what should have been in hand
            $table->string('description', 200)->nullable();
            $table->string('reference', 80)->nullable();
            $table->uuid('account_id')->nullable();
            $table->string('reason', 300)->nullable();
            $table->uuid('entered_by_account_id');
            $table->timestamp('saved_on_site_at')->nullable();
            $table->uuid('decided_by_account_id')->nullable();
            $table->timestamp('decided_at')->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['float_id', 'move_number'], 'acc_petty_number_uq');
            $table->index(['company_id', 'state'], 'acc_petty_waiting_ix');
        });

        Schema::create('accounting_files', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('owner_kind', 10); // bill | payment | petty
            $table->uuid('owner_id');
            $table->string('object_id', 64);
            $table->char('checksum', 64);
            $table->string('media_type', 40);
            $table->uuid('added_by_account_id');
            $table->timestamp('created_at');
            $table->unique(['owner_kind', 'owner_id', 'checksum'], 'acc_file_once_uq');
        });

        // The company's private history. Never shown in the project activity log, and never holds an amount.
        Schema::create('accounting_events', function (Blueprint $table): void {
            $table->id();
            $table->uuid('company_id');
            $table->string('record_kind', 16);
            $table->uuid('record_id');
            $table->string('action', 24);
            $table->string('reason', 300)->nullable();
            $table->uuid('actor_account_id');
            $table->timestamp('occurred_at');
            $table->index(['company_id', 'record_kind', 'record_id'], 'acc_event_record_ix');
        });
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
    }
};
