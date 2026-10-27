<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_site_handover_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('handover_id');
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'csh_revision_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'csh_revision_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('contract_business_version');
            $table->date('inspection_date');
            $table->date('effective_date');
            $table->text('site_conditions');
            $table->text('constraints');
            $table->text('observations');
            $table->uuid('designated_owner_project_manager_id');
            $table->foreign('designated_owner_project_manager_id', 'csh_owner_signer_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('designated_contractor_site_manager_id');
            $table->foreign('designated_contractor_site_manager_id', 'csh_contractor_signer_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('created_by_customer_account_id');
            $table->foreign('created_by_customer_account_id', 'csh_created_by_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->json('attachment_evidence_refs')->nullable();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['handover_id', 'business_version'], 'contract_handover_version_unique');
            $table->index(['contract_id', 'business_version'], 'contract_handover_contract_version_idx');
        });

        Schema::create('contract_site_handover_signatures', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('handover_revision_id');
            $table->foreign('handover_revision_id', 'csh_sig_revision_fk')->references('id')->on('contract_site_handover_revisions')->restrictOnDelete();
            $table->unsignedInteger('handover_business_version');
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'csh_sig_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'csh_sig_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->string('role_id', 64);
            $table->timestampTz('recorded_at');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();
            $table->unique(['handover_revision_id', 'role_id'], 'contract_handover_role_signature_unique');
            $table->unique(['handover_revision_id', 'actor_customer_account_id'], 'contract_handover_actor_signature_unique');
        });

        Schema::create('contract_site_handover_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'contract_handover_command_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'csh_command_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('command_type', 40);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('contract_site_handover_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'csh_audit_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'csh_audit_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'csh_audit_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('record_id');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['project_id', 'record_id', 'occurred_at'], 'contract_handover_audit_record_idx');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        foreach (['contract_site_handover_revisions', 'contract_site_handover_signatures', 'contract_site_handover_commands', 'contract_site_handover_audits'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('contract_site_handover_audits');
        Schema::dropIfExists('contract_site_handover_commands');
        Schema::dropIfExists('contract_site_handover_signatures');
        Schema::dropIfExists('contract_site_handover_revisions');
    }

    /** @param 'mysql'|'mariadb'|'sqlite' $driver */
    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Contract handover history requires MySQL or SQLite.');
        }

        foreach (['contract_site_handover_revisions', 'contract_site_handover_signatures', 'contract_site_handover_commands', 'contract_site_handover_audits'] as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Contract handover history is append-only'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Contract handover history is append-only'); END");

                continue;
            }

            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract handover history is append-only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract handover history is append-only'");
        }
    }
};
