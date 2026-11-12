<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payment_ipc_claims', function (Blueprint $table): void {
            $table->uuid('revision_of_claim_id')->nullable()->unique('payment_ipc_claim_revision_parent_uq');
            $table->foreign('revision_of_claim_id', 'payment_ipc_claim_revision_parent_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
        });

        Schema::create('payment_ipc_claim_re_returns', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id')->unique('payment_ipc_re_return_claim_uq');
            $table->uuid('qs_decision_id')->unique('payment_ipc_re_return_qs_uq');
            $table->uuid('contract_id');
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('target_concurrency_version');
            $table->uuid('re_customer_account_id');
            $table->uuid('re_company_id');
            $table->string('re_role_id', 64);
            $table->text('comments');
            $table->timestampTz('returned_at');
            $table->unsignedInteger('business_version')->default(1);
            $table->timestamps();
            $table->foreign('claim_id', 'payment_ipc_re_return_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('qs_decision_id', 'payment_ipc_re_return_qs_fk')->references('id')->on('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreign('contract_id', 'payment_ipc_re_return_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('re_customer_account_id', 'payment_ipc_re_return_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreign('re_company_id', 'payment_ipc_re_return_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->index(['contract_id', 'returned_at'], 'payment_ipc_re_return_contract_idx');
        });

        Schema::create('payment_ipc_claim_re_return_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('return_id')->unique('payment_ipc_re_return_command_result_uq');
            $table->uuid('actor_customer_account_id');
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
            $table->foreign('return_id', 'payment_ipc_re_return_command_result_fk')->references('id')->on('payment_ipc_claim_re_returns')->restrictOnDelete();
            $table->foreign('actor_customer_account_id', 'payment_ipc_re_return_command_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        foreach (['payment_ipc_claim_re_returns', 'payment_ipc_claim_re_return_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC RE return history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC RE return history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_claim_re_return_commands', 'payment_ipc_claim_re_returns'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('payment_ipc_claim_re_return_commands');
        Schema::dropIfExists('payment_ipc_claim_re_returns');
        Schema::table('payment_ipc_claims', function (Blueprint $table): void {
            $table->dropForeign('payment_ipc_claim_revision_parent_fk');
            $table->dropUnique('payment_ipc_claim_revision_parent_uq');
            $table->dropColumn('revision_of_claim_id');
        });
    }
};
