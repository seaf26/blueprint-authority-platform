<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_owner_disputes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id');
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('target_concurrency_version');
            $table->uuid('qs_decision_id');
            $table->uuid('re_certification_id');
            $table->text('owner_reason');
            $table->foreignUuid('owner_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('owner_role_id', 64);
            $table->timestampTz('disputed_at');
            $table->timestamps();
            $table->index(['contract_id', 'project_id', 'disputed_at'], 'payment_ipc_owner_dispute_scope_idx');
            $table->foreign('claim_id')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('contract_id')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('qs_decision_id')->references('id')->on('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreign('re_certification_id')->references('id')->on('payment_ipc_claim_re_certifications')->restrictOnDelete();
        });

        Schema::create('payment_ipc_owner_dispute_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('dispute_id')->unique('payment_ipc_owner_dispute_response_uq');
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('target_concurrency_version');
            $table->uuid('qs_decision_id');
            $table->uuid('re_certification_id');
            $table->text('response_reason');
            $table->foreignUuid('re_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_owner_re_actor_fk')->restrictOnDelete();
            $table->foreignUuid('re_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('re_role_id', 64);
            $table->timestampTz('responded_at');
            $table->timestamps();
            $table->foreign('dispute_id')->references('id')->on('payment_ipc_owner_disputes')->restrictOnDelete();
            $table->foreign('qs_decision_id')->references('id')->on('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreign('re_certification_id')->references('id')->on('payment_ipc_claim_re_certifications')->restrictOnDelete();
        });

        Schema::create('payment_ipc_owner_dispute_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('action', 40);
            $table->uuid('dispute_id')->nullable();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_owner_dispute_command_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
            $table->foreign('dispute_id')->references('id')->on('payment_ipc_owner_disputes')->restrictOnDelete();
        });

        foreach (['payment_ipc_owner_disputes', 'payment_ipc_owner_dispute_responses', 'payment_ipc_owner_dispute_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC owner dispute history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC owner dispute history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_owner_dispute_commands', 'payment_ipc_owner_dispute_responses', 'payment_ipc_owner_disputes'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('payment_ipc_owner_dispute_commands');
        Schema::dropIfExists('payment_ipc_owner_dispute_responses');
        Schema::dropIfExists('payment_ipc_owner_disputes');
    }
};
