<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 363, section 6: payments of a contract that are not certificates (the advance, and settling what was left
        // of a certificate). Rows are only ever added; that is enforced in code because the live database refuses triggers.
        Schema::create('payment_contract_payables', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->uuid('project_id');
            $table->string('kind', 24);
            $table->unsignedInteger('sequence');
            $table->unsignedInteger('rules_version');
            $table->char('currency', 3);
            $table->unsignedBigInteger('base_minor');
            $table->unsignedBigInteger('vat_minor');
            $table->json('deductions');
            $table->unsignedBigInteger('amount_minor');
            $table->text('reason')->nullable();
            $table->uuid('guarantee_file_version_id')->nullable();
            $table->uuid('approved_by_customer_account_id');
            $table->uuid('command_id')->unique('payment_contract_payable_command_uq');
            $table->char('command_fingerprint', 64);
            $table->timestampTz('approved_at');
            $table->timestampTz('created_at');
            // One advance per contract, even when two people approve at the same moment.
            $table->unique(['contract_id', 'kind', 'sequence'], 'payment_contract_payable_kind_uq');
            $table->foreign('contract_id', 'payment_contract_payable_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('approved_by_customer_account_id', 'payment_contract_payable_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('payment_contract_transfers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('payable_id');
            $table->string('transfer_reference', 128);
            $table->unsignedBigInteger('amount_minor');
            $table->timestampTz('transferred_at');
            $table->json('evidence_file_version_ids');
            $table->uuid('verifying_customer_account_id');
            $table->uuid('command_id')->unique('payment_contract_transfer_command_uq');
            $table->char('command_fingerprint', 64);
            $table->timestampTz('verified_at');
            $table->timestampTz('created_at');
            // The same bank transfer is never counted twice on one payment.
            $table->unique(['payable_id', 'transfer_reference'], 'payment_contract_transfer_reference_uq');
            $table->foreign('payable_id', 'payment_contract_transfer_payable_fk')->references('id')->on('payment_contract_payables')->restrictOnDelete();
            $table->foreign('verifying_customer_account_id', 'payment_contract_transfer_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('payment_contract_receipts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('transfer_id')->unique('payment_contract_receipt_transfer_uq');
            $table->uuid('receipt_customer_account_id');
            $table->uuid('command_id')->unique('payment_contract_receipt_command_uq');
            $table->timestampTz('received_at');
            $table->timestampTz('created_at');
            $table->foreign('transfer_id', 'payment_contract_receipt_transfer_fk')->references('id')->on('payment_contract_transfers')->restrictOnDelete();
            $table->foreign('receipt_customer_account_id', 'payment_contract_receipt_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        // The payment IPC history table only takes certificate claims, so these payments keep their own.
        Schema::create('payment_contract_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->uuid('actor_customer_account_id');
            $table->uuid('company_id');
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->uuid('record_id');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['project_id', 'occurred_at'], 'payment_contract_audit_project_idx');
            $table->foreign('actor_customer_account_id', 'payment_contract_audit_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('contract_id', 'payment_contract_audit_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_contract_audits');
        Schema::dropIfExists('payment_contract_receipts');
        Schema::dropIfExists('payment_contract_transfers');
        Schema::dropIfExists('payment_contract_payables');
    }
};
