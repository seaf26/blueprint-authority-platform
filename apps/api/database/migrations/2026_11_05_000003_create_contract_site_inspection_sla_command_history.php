<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_site_inspection_sla_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'cssic_contract_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'cssic_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'cssic_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');

            $table->index(['contract_id', 'created_at'], 'cssic_contract_time_idx');
            $table->index(['project_id', 'actor_customer_account_id', 'created_at'], 'cssic_scope_actor_time_idx');
        });
        Schema::create('contract_site_inspection_sla_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique('cssia_event_uq');
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'cssia_contract_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'cssia_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'cssia_actor_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'cssia_company_fk')->restrictOnDelete();
            $table->string('action', 96);
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');

            $table->index(['contract_id', 'occurred_at'], 'cssia_contract_time_idx');
            $table->index(['project_id', 'occurred_at'], 'cssia_project_time_idx');
            $table->index(['actor_customer_account_id', 'occurred_at'], 'cssia_actor_time_idx');
        });

        foreach (['contract_site_inspection_sla_commands', 'contract_site_inspection_sla_audits'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['contract_site_inspection_sla_commands', 'contract_site_inspection_sla_audits'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('contract_site_inspection_sla_audits');
        Schema::dropIfExists('contract_site_inspection_sla_commands');
    }
};
