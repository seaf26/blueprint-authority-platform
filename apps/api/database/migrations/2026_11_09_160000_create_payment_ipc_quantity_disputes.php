<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_claim_qs_line_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('decision_id');
            $table->uuid('claim_id');
            $table->uuid('claim_line_id');
            $table->unsignedInteger('target_business_version');
            $table->decimal('claimed_quantity', 30, 9);
            $table->decimal('certified_quantity', 30, 9);
            $table->text('reduction_reason')->nullable();
            $table->json('evidence_refs');
            $table->foreignUuid('qs_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_qs_actor_fk')->restrictOnDelete();
            $table->timestampTz('decided_at');
            $table->timestamps();
            $table->unique('claim_line_id', 'payment_ipc_qs_line_uq');
            $table->foreign('decision_id')->references('id')->on('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreign('claim_id')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('claim_line_id')->references('id')->on('payment_ipc_claim_lines')->restrictOnDelete();
        });

        Schema::table('contracts', function (Blueprint $table): void {
            $table->unsignedInteger('payment_quantity_review_window_seconds')->nullable();
            $table->string('payment_quantity_dispute_contractor_action', 96)->nullable();
            $table->string('payment_quantity_dispute_re_review_action', 96)->nullable();
            $table->string('payment_quantity_dispute_escalation_action', 96)->nullable();
            $table->string('payment_quantity_dispute_owner_resolution_action', 96)->nullable();
        });

        Schema::create('payment_ipc_quantity_disputes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id');
            $table->uuid('claim_line_id');
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->unsignedInteger('ipc_business_version');
            $table->decimal('original_claimed_quantity', 30, 9);
            $table->decimal('qs_quantity', 30, 9);
            $table->text('qs_reduction_reason');
            $table->json('contractor_evidence_refs');
            $table->foreignUuid('contractor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_dispute_contractor_fk')->restrictOnDelete();
            $table->foreignUuid('contractor_company_id')->constrained('companies')->restrictOnDelete();
            $table->timestampTz('submitted_at');
            $table->timestamps();
            $table->unique(['claim_id', 'claim_line_id'], 'payment_ipc_quantity_dispute_line_uq');
            $table->foreign('claim_id')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('claim_line_id')->references('id')->on('payment_ipc_claim_lines')->restrictOnDelete();
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('contract_id')->references('id')->on('contracts')->restrictOnDelete();
        });

        Schema::create('payment_ipc_quantity_dispute_actions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('dispute_id');
            $table->string('action', 40);
            $table->unsignedInteger('target_ipc_business_version');
            $table->decimal('supported_quantity', 30, 9)->nullable();
            $table->text('rationale')->nullable();
            $table->json('evidence_refs');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_dispute_action_actor_fk')->restrictOnDelete();
            $table->foreignUuid('actor_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('actor_role_id', 64);
            $table->timestampTz('recorded_at');
            $table->timestamps();
            $table->unique(['dispute_id', 'action'], 'payment_ipc_quantity_dispute_action_uq');
            $table->foreign('dispute_id')->references('id')->on('payment_ipc_quantity_disputes')->restrictOnDelete();
        });

        Schema::create('payment_ipc_quantity_dispute_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('action', 40);
            $table->uuid('dispute_id')->nullable();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_dispute_command_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
            $table->foreign('dispute_id')->references('id')->on('payment_ipc_quantity_disputes')->restrictOnDelete();
        });

        foreach (['payment_ipc_claim_qs_line_decisions', 'payment_ipc_quantity_disputes', 'payment_ipc_quantity_dispute_actions', 'payment_ipc_quantity_dispute_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC quantity dispute history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC quantity dispute history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_quantity_dispute_commands', 'payment_ipc_quantity_dispute_actions', 'payment_ipc_quantity_disputes', 'payment_ipc_claim_qs_line_decisions'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('payment_ipc_quantity_dispute_commands');
        Schema::dropIfExists('payment_ipc_quantity_dispute_actions');
        Schema::dropIfExists('payment_ipc_quantity_disputes');
        Schema::dropIfExists('payment_ipc_claim_qs_line_decisions');
        Schema::table('contracts', function (Blueprint $table): void {
            $table->dropColumn([
                'payment_quantity_review_window_seconds',
                'payment_quantity_dispute_contractor_action',
                'payment_quantity_dispute_re_review_action',
                'payment_quantity_dispute_escalation_action',
                'payment_quantity_dispute_owner_resolution_action',
            ]);
        });
    }
};
