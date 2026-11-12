<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = [
        'payment_ipc_claim_receipts',
        'payment_ipc_claim_installment_commands',
        'payment_ipc_claim_installments',
        'payment_ipc_claim_approved_payables',
    ];

    public function up(): void
    {
        Schema::create('payment_ipc_claim_approved_payables', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('instruction_id')->unique('payment_ipc_payable_instruction_uq');
            $table->uuid('claim_id');
            $table->unsignedInteger('claim_business_version');
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->uuid('evidence_file_version_id');
            $table->uuid('owner_customer_account_id');
            $table->timestampTz('approved_at');
            $table->timestamps();
            $table->foreign('instruction_id', 'payment_ipc_payable_instruction_fk')->references('id')->on('payment_ipc_claim_owner_instructions')->restrictOnDelete();
            $table->foreign('claim_id', 'payment_ipc_payable_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('owner_customer_account_id', 'payment_ipc_payable_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('payment_ipc_claim_installments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id');
            $table->uuid('instruction_id');
            $table->unsignedInteger('claim_business_version');
            $table->uuid('verified_transfer_id')->unique('payment_ipc_installment_transfer_id_uq');
            $table->string('transfer_reference', 128);
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->timestampTz('transferred_at');
            $table->json('evidence_file_version_ids');
            $table->uuid('verifying_customer_account_id');
            $table->string('verifying_role_id', 64);
            $table->uuid('event_id')->unique('payment_ipc_installment_event_uq');
            $table->timestampTz('verified_at');
            $table->timestamps();
            $table->foreign('claim_id', 'payment_ipc_installment_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('instruction_id', 'payment_ipc_installment_instruction_fk')->references('id')->on('payment_ipc_claim_owner_instructions')->restrictOnDelete();
            $table->foreign('verifying_customer_account_id', 'payment_ipc_installment_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->index(['claim_id', 'claim_business_version', 'verified_at', 'id'], 'payment_ipc_installment_history_idx');
        });

        Schema::create('payment_ipc_claim_installment_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('installment_id');
            $table->uuid('actor_customer_account_id');
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
            $table->foreign('installment_id', 'payment_ipc_installment_command_result_fk')->references('id')->on('payment_ipc_claim_installments')->restrictOnDelete();
            $table->foreign('actor_customer_account_id', 'payment_ipc_installment_command_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('payment_ipc_claim_receipts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('installment_id')->unique('payment_ipc_receipt_installment_uq');
            $table->uuid('claim_id');
            $table->uuid('receipt_customer_account_id');
            $table->string('receipt_role_id', 64);
            $table->string('command_id', 128)->unique('payment_ipc_receipt_command_uq');
            $table->uuid('event_id')->unique('payment_ipc_receipt_event_uq');
            $table->timestampTz('received_at');
            $table->timestamps();
            $table->foreign('installment_id', 'payment_ipc_receipt_installment_fk')->references('id')->on('payment_ipc_claim_installments')->restrictOnDelete();
            $table->foreign('claim_id', 'payment_ipc_receipt_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('receipt_customer_account_id', 'payment_ipc_receipt_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        foreach (self::TABLES as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC installment history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC installment history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }

        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
    }
};
