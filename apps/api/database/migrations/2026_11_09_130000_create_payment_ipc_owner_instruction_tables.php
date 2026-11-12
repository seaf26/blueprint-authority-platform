<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_claim_owner_instructions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id')->unique('payment_ipc_owner_claim_uq');
            $table->uuid('qs_decision_id')->unique('payment_ipc_owner_qs_uq');
            $table->uuid('re_certification_id')->unique('payment_ipc_owner_re_uq');
            $table->uuid('contract_id');
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('target_concurrency_version');
            $table->uuid('owner_customer_account_id');
            $table->string('owner_role_id', 64);
            $table->unsignedInteger('business_version')->default(1);
            $table->timestampTz('issued_at');
            $table->timestamps();
        });

        Schema::table('payment_ipc_claim_owner_instructions', function (Blueprint $table): void {
            $table->foreign('claim_id', 'payment_ipc_owner_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('qs_decision_id', 'payment_ipc_owner_qs_fk')->references('id')->on('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreign('re_certification_id', 'payment_ipc_owner_re_fk')->references('id')->on('payment_ipc_claim_re_certifications')->restrictOnDelete();
            $table->foreign('contract_id', 'payment_ipc_owner_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('owner_customer_account_id', 'payment_ipc_owner_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('payment_ipc_claim_owner_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('instruction_id');
            $table->uuid('actor_customer_account_id');
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::table('payment_ipc_claim_owner_commands', function (Blueprint $table): void {
            $table->foreign('instruction_id', 'payment_ipc_owner_command_result_fk')->references('id')->on('payment_ipc_claim_owner_instructions')->restrictOnDelete();
            $table->foreign('actor_customer_account_id', 'payment_ipc_owner_command_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        foreach (['payment_ipc_claim_owner_instructions', 'payment_ipc_claim_owner_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC Owner instruction history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC Owner instruction history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_claim_owner_commands', 'payment_ipc_claim_owner_instructions'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }

        Schema::dropIfExists('payment_ipc_claim_owner_commands');
        Schema::dropIfExists('payment_ipc_claim_owner_instructions');
    }
};
