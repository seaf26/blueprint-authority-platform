<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_variation_orders', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->unsignedInteger('contract_business_version');
            $table->uuid('contract_work_item_id');
            $table->unsignedInteger('current_business_version');
            $table->string('state', 64);
            $table->foreignUuid('created_by_customer_account_id')->constrained('customer_accounts', 'id', 'payment_vo_creator_account_fk')->restrictOnDelete();
            $table->foreignUuid('created_by_company_id')->constrained('companies', 'id', 'payment_vo_creator_company_fk')->restrictOnDelete();
            $table->string('created_by_role_id', 64);
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->index(['contract_id', 'project_id', 'created_at'], 'payment_vo_scope_idx');
            $table->foreign('project_id')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('contract_id')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('contract_work_item_id', 'payment_vo_work_item_fk')->references('id')->on('contract_work_items')->restrictOnDelete();
            $table->unique(['id', 'contract_id', 'project_id'], 'payment_vo_exact_scope_uq');
        });

        Schema::create('payment_variation_order_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('variation_order_id');
            $table->uuid('contract_id');
            $table->uuid('project_id');
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('contract_business_version');
            $table->uuid('contract_work_item_id');
            $table->uuid('work_item_source_file_version_id');
            $table->string('work_item_code', 128);
            $table->text('origin');
            $table->text('reason');
            $table->text('changed_scope');
            $table->string('estimated_value', 128);
            $table->string('currency', 32);
            $table->text('time_impact');
            $table->json('evidence_file_version_ids');
            $table->foreignUuid('created_by_customer_account_id')->constrained('customer_accounts', 'id', 'payment_vo_version_actor_fk')->restrictOnDelete();
            $table->foreignUuid('created_by_company_id')->constrained('companies', 'id', 'payment_vo_version_company_fk')->restrictOnDelete();
            $table->string('created_by_role_id', 64);
            $table->timestampTz('created_at');
            $table->unique(['variation_order_id', 'business_version'], 'payment_vo_version_uq');
            $table->foreign(['variation_order_id', 'contract_id', 'project_id'], 'payment_vo_version_scope_fk')
                ->references(['id', 'contract_id', 'project_id'])->on('payment_variation_orders')->restrictOnDelete();
            $table->foreign('contract_work_item_id', 'payment_vo_version_work_fk')->references('id')->on('contract_work_items')->restrictOnDelete();
        });

        Schema::create('payment_variation_order_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('variation_order_id');
            $table->uuid('contract_id');
            $table->uuid('project_id');
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('contract_business_version');
            $table->string('decision_role', 40);
            $table->string('decision', 24);
            $table->text('rationale');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_vo_dec_actor_fk')->restrictOnDelete();
            $table->foreignUuid('actor_company_id')->constrained('companies', 'id', 'payment_vo_dec_company_fk')->restrictOnDelete();
            $table->string('actor_role_id', 64);
            $table->timestampTz('decided_at');
            $table->foreign(['variation_order_id', 'contract_id', 'project_id'], 'payment_vo_dec_scope_fk')
                ->references(['id', 'contract_id', 'project_id'])->on('payment_variation_orders')->restrictOnDelete();
            $table->unique(['variation_order_id', 'target_business_version', 'decision_role'], 'payment_vo_decision_role_version_uq');
            $table->index(['contract_id', 'project_id', 'target_business_version'], 'payment_vo_decision_scope_idx');
        });

        Schema::create('payment_variation_order_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('action', 48);
            $table->uuid('variation_order_id')->nullable();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_vo_cmd_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
            $table->foreign('variation_order_id')->references('id')->on('payment_variation_orders')->restrictOnDelete();
        });

        Schema::create('payment_variation_order_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'payment_vo_audit_actor_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'payment_vo_audit_company_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'payment_vo_audit_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'payment_vo_audit_contract_fk')->restrictOnDelete();
            $table->uuid('variation_order_id');
            $table->unsignedInteger('business_version');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->foreign('variation_order_id')->references('id')->on('payment_variation_orders')->restrictOnDelete();
            $table->index(['contract_id', 'project_id', 'occurred_at'], 'payment_vo_audit_scope_idx');
        });

        foreach (['payment_variation_order_versions', 'payment_variation_order_decisions', 'payment_variation_order_commands', 'payment_variation_order_audits'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment variation-order history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment variation-order history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_variation_order_commands', 'payment_variation_order_decisions', 'payment_variation_order_versions', 'payment_variation_order_audits'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('payment_variation_order_commands');
        Schema::dropIfExists('payment_variation_order_audits');
        Schema::dropIfExists('payment_variation_order_decisions');
        Schema::dropIfExists('payment_variation_order_versions');
        Schema::dropIfExists('payment_variation_orders');
    }
};
