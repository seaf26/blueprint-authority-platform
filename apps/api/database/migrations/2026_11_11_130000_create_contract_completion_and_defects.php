<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_completion_configurations', function (Blueprint $table): void {
            $table->uuid('contract_id')->primary();
            $table->foreign('contract_id', 'ccc_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->unsignedInteger('defects_liability_duration_days')->nullable();
            $table->string('defect_closure_authority_role_id', 96)->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->uuid('updated_by_customer_account_id');
            $table->foreign('updated_by_customer_account_id', 'ccc_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('updated_at');
        });

        Schema::create('contract_completion_certificates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'ccc_cert_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id')->index();
            $table->foreign('project_id', 'ccc_cert_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->unsignedInteger('certificate_version');
            $table->unsignedInteger('contract_record_version');
            $table->date('effective_date');
            $table->json('outstanding_items');
            $table->json('evidence_file_version_ids');
            $table->uuid('issuer_customer_account_id');
            $table->foreign('issuer_customer_account_id', 'ccc_cert_issuer_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('issuer_role_reference', 96);
            $table->timestampTz('issued_at');
            $table->unique(['contract_id', 'certificate_version'], 'ccc_cert_version_unique');
            $table->unique(['id', 'contract_id', 'certificate_version'], 'ccc_cert_exact_ref_unique');
            $table->index(['contract_id', 'issued_at'], 'ccc_cert_current_idx');
        });

        Schema::create('contract_completion_certificate_approvals', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('certificate_id');
            $table->foreign('certificate_id', 'ccca_certificate_fk')->references('id')->on('contract_completion_certificates')->restrictOnDelete();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'ccca_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->unsignedInteger('certificate_version');
            $table->foreign(['certificate_id', 'contract_id', 'certificate_version'], 'ccca_exact_certificate_fk')
                ->references(['id', 'contract_id', 'certificate_version'])->on('contract_completion_certificates')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'ccca_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 96);
            $table->timestampTz('approved_at');
            $table->unique(['certificate_id', 'certificate_version'], 'ccca_same_version_unique');
        });

        Schema::create('contract_defects', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cd_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id')->index();
            $table->foreign('project_id', 'cd_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('certificate_id');
            $table->foreign('certificate_id', 'cd_certificate_fk')->references('id')->on('contract_completion_certificates')->restrictOnDelete();
            $table->unsignedInteger('certificate_version');
            $table->foreign(['certificate_id', 'contract_id', 'certificate_version'], 'cd_exact_certificate_fk')
                ->references(['id', 'contract_id', 'certificate_version'])->on('contract_completion_certificates')->restrictOnDelete();
            $table->text('description');
            $table->uuid('responsible_party_reference');
            $table->json('evidence_file_version_ids');
            $table->uuid('reported_by_customer_account_id');
            $table->foreign('reported_by_customer_account_id', 'cd_reporter_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('reported_at');
            $table->string('status', 24)->default('open');
            $table->index(['contract_id', 'certificate_id', 'status'], 'cd_contract_certificate_status_idx');
            $table->unique(['id', 'contract_id'], 'cd_exact_contract_ref_unique');
        });

        Schema::create('contract_defect_corrections', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('defect_id');
            $table->foreign('defect_id', 'cdc_defect_fk')->references('id')->on('contract_defects')->restrictOnDelete();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cdc_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign(['defect_id', 'contract_id'], 'cdc_exact_defect_fk')->references(['id', 'contract_id'])->on('contract_defects')->restrictOnDelete();
            $table->json('evidence_file_version_ids');
            $table->text('correction');
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'cdc_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->index(['contract_id', 'defect_id'], 'cdc_contract_defect_idx');
        });

        Schema::create('contract_defect_closure_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('defect_id');
            $table->foreign('defect_id', 'cdcd_defect_fk')->references('id')->on('contract_defects')->restrictOnDelete();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cdcd_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign(['defect_id', 'contract_id'], 'cdcd_exact_defect_fk')->references(['id', 'contract_id'])->on('contract_defects')->restrictOnDelete();
            $table->string('decision', 16);
            $table->text('reason');
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'cdcd_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 96);
            $table->timestampTz('decided_at');
            $table->index(['contract_id', 'defect_id', 'decided_at'], 'cdcd_contract_defect_time_idx');
        });

        Schema::create('contract_completion_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->uuid('contract_id')->index();
            $table->foreign('contract_id', 'ccc_cmd_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'ccc_cmd_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('action', 96);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('contract_completion_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique('ccau_event_uq');
            $table->foreignUuid('command_id')->constrained('contract_completion_commands', 'command_id', 'ccau_command_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'ccau_contract_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'ccau_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'ccau_actor_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'ccau_company_fk')->restrictOnDelete();
            $table->string('action', 96);
            $table->string('role_reference', 96);
            $table->string('record_type', 96);
            $table->uuid('record_id');
            $table->json('source_facts');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['contract_id', 'occurred_at'], 'ccau_contract_time_idx');
            $table->index(['project_id', 'occurred_at'], 'ccau_project_time_idx');
            $table->index(['actor_customer_account_id', 'occurred_at'], 'ccau_actor_time_idx');
        });

        foreach ([
            'contract_completion_certificates',
            'contract_completion_certificate_approvals',
            'contract_defect_corrections',
            'contract_defect_closure_decisions',
            'contract_completion_commands',
            'contract_completion_audits',
        ] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract completion history is append-only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract completion history is append-only'");
        }
    }

    public function down(): void
    {
        foreach ([
            'contract_completion_certificates',
            'contract_completion_certificate_approvals',
            'contract_defect_corrections',
            'contract_defect_closure_decisions',
            'contract_completion_commands',
            'contract_completion_audits',
        ] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('contract_completion_audits');
        Schema::dropIfExists('contract_completion_commands');
        Schema::dropIfExists('contract_defect_closure_decisions');
        Schema::dropIfExists('contract_defect_corrections');
        Schema::dropIfExists('contract_defects');
        Schema::dropIfExists('contract_completion_certificate_approvals');
        Schema::dropIfExists('contract_completion_certificates');
        Schema::dropIfExists('contract_completion_configurations');
    }
};
