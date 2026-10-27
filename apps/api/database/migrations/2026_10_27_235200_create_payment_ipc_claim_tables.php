<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_claims', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contractor_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('state', 24)->default('submitted');
            $table->unsignedInteger('business_version')->default(1);
            $table->timestampTz('submitted_at');
            $table->timestamps();

            $table->index(['contract_id', 'contract_business_version', 'state'], 'payment_ipc_contract_state');
        });

        Schema::create('payment_ipc_claim_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('claim_id')->constrained('payment_ipc_claims')->restrictOnDelete();
            $table->uuid('site_accepted_quantity_id');
            $table->unsignedInteger('site_quantity_business_version');
            $table->uuid('site_grade_decision_id');
            $table->string('site_grade', 1);
            $table->uuid('site_inspection_request_id');
            $table->uuid('contract_work_item_id');
            $table->unsignedInteger('contract_business_version');
            $table->decimal('accepted_quantity', 30, 9);
            $table->decimal('claimed_quantity', 30, 9);
            $table->string('unit', 32);
            $table->json('condition_snapshot')->nullable();
            $table->json('evidence_refs');
            $table->timestamps();

            $table->unique(['claim_id', 'site_accepted_quantity_id'], 'payment_ipc_claim_site_quantity_uq');
            $table->index(['site_accepted_quantity_id', 'site_quantity_business_version'], 'payment_ipc_site_quantity_lookup');
        });

        Schema::create('payment_ipc_claim_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('claim_id')->constrained('payment_ipc_claims')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('payment_ipc_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('record_id')->constrained('payment_ipc_claims')->restrictOnDelete();
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
        });

        foreach (['payment_ipc_claims', 'payment_ipc_claim_lines', 'payment_ipc_claim_commands', 'payment_ipc_audits'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC claim history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC claim history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_claims', 'payment_ipc_claim_lines', 'payment_ipc_claim_commands', 'payment_ipc_audits'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }

        Schema::dropIfExists('payment_ipc_audits');
        Schema::dropIfExists('payment_ipc_claim_commands');
        Schema::dropIfExists('payment_ipc_claim_lines');
        Schema::dropIfExists('payment_ipc_claims');
    }
};
