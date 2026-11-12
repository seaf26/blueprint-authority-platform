<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_claim_drafts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contractor_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('contractor_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('contract_work_item_id')->constrained('contract_work_items')->restrictOnDelete();
            $table->unsignedInteger('business_version')->default(0);
            $table->string('state', 24)->default('active');
            $table->foreignUuid('submitted_claim_id')->nullable()->constrained('payment_ipc_claims')->restrictOnDelete();
            $table->timestamps();

            $table->unique(
                ['contract_id', 'contractor_account_id', 'contract_work_item_id'],
                'payment_ipc_draft_owner_work_item_uq',
            );
            $table->index(['project_id', 'contract_id', 'contractor_company_id'], 'payment_ipc_draft_contract_scope');
        });

        Schema::create('payment_ipc_claim_draft_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('draft_id')->constrained('payment_ipc_claim_drafts')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('contract_business_version');
            $table->string('state', 24);
            $table->json('lines');
            $table->foreignUuid('recorded_by_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_draft_record_actor_fk')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->timestamps();

            $table->unique(['draft_id', 'business_version'], 'payment_ipc_draft_version_uq');
        });

        Schema::create('payment_ipc_claim_draft_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('draft_id')->constrained('payment_ipc_claim_drafts')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_draft_command_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('payment_ipc_claim_draft_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->foreignUuid('draft_id')->constrained('payment_ipc_claim_drafts')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_ipc_draft_action_actor_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
        });

        foreach (['payment_ipc_claim_draft_versions', 'payment_ipc_claim_draft_commands', 'payment_ipc_claim_draft_audits'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC draft history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC draft history is immutable'");
        }

    }

    public function down(): void
    {
        foreach (['payment_ipc_claim_draft_audits', 'payment_ipc_claim_draft_commands', 'payment_ipc_claim_draft_versions'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }

        Schema::dropIfExists('payment_ipc_claim_draft_audits');
        Schema::dropIfExists('payment_ipc_claim_draft_commands');
        Schema::dropIfExists('payment_ipc_claim_draft_versions');
        Schema::dropIfExists('payment_ipc_claim_drafts');
    }
};
