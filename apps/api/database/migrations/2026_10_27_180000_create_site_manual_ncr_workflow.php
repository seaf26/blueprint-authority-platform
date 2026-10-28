<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_manual_ncrs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'smn_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'smn_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->string('discipline', 32);
            $table->string('location', 255);
            $table->text('description');
            $table->string('severity', 32);
            $table->text('required_corrective_action');
            $table->timestampTz('deadline_at');
            $table->json('evidence_refs');
            $table->string('origin', 16)->default('manual');
            $table->string('state', 32)->default('open');
            $table->foreignUuid('issued_by_customer_account_id')->constrained('customer_accounts', 'id', 'smn_issuer_fk')->restrictOnDelete();
            $table->uuid('issuer_company_id');
            $table->timestampTz('issued_at');
            $table->unsignedInteger('business_version')->default(1);
            $table->timestamps();
            $table->index(['project_id', 'contract_id', 'state', 'severity'], 'smn_project_state_severity_idx');
        });

        Schema::create('site_manual_ncr_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('ncr_id')->constrained('site_manual_ncrs', 'id', 'smnr_ncr_fk')->restrictOnDelete();
            $table->text('action_taken');
            $table->timestampTz('completed_at');
            $table->timestampTz('submitted_at');
            $table->boolean('late');
            $table->json('evidence_refs');
            $table->foreignUuid('linked_inspection_request_id')->nullable()->constrained('site_inspection_requests', 'id', 'smnr_ir_fk')->restrictOnDelete();
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'smnr_actor_fk')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->unsignedInteger('business_version')->default(1);
            $table->timestampTz('created_at');
            $table->unique(['ncr_id', 'business_version'], 'smnr_ncr_version_uq');
        });

        Schema::create('site_manual_ncr_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('ncr_id')->constrained('site_manual_ncrs', 'id', 'smnd_ncr_fk')->restrictOnDelete();
            $table->foreignUuid('response_id')->constrained('site_manual_ncr_responses', 'id', 'smnd_response_fk')->restrictOnDelete();
            $table->string('decision', 32);
            $table->text('reason');
            $table->text('further_instructions')->nullable();
            $table->json('evidence_refs');
            $table->foreignUuid('decided_by_customer_account_id')->constrained('customer_accounts', 'id', 'smnd_actor_fk')->restrictOnDelete();
            $table->uuid('decided_by_company_id');
            $table->timestampTz('decided_at');
            $table->unsignedInteger('business_version')->default(1);
            $table->timestampTz('created_at');
        });

        Schema::create('site_manual_ncr_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('action', 32);
            $table->uuid('record_id');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'smnc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_manual_ncrs_immutable_update BEFORE UPDATE ON site_manual_ncrs FOR EACH ROW BEGIN IF NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.contract_id <=> OLD.contract_id) OR NOT (NEW.contract_business_version <=> OLD.contract_business_version) OR NOT (NEW.discipline <=> OLD.discipline) OR NOT (NEW.location <=> OLD.location) OR NOT (NEW.description <=> OLD.description) OR NOT (NEW.severity <=> OLD.severity) OR NOT (NEW.required_corrective_action <=> OLD.required_corrective_action) OR NOT (NEW.deadline_at <=> OLD.deadline_at) OR NOT (NEW.evidence_refs <=> OLD.evidence_refs) OR NOT (NEW.origin <=> OLD.origin) OR NOT (NEW.issued_by_customer_account_id <=> OLD.issued_by_customer_account_id) OR NOT (NEW.issuer_company_id <=> OLD.issuer_company_id) OR NOT (NEW.issued_at <=> OLD.issued_at) OR NEW.state NOT IN ('open','closed') OR OLD.state = 'closed' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR source facts are immutable'; END IF; END");
        foreach (['site_manual_ncr_responses', 'site_manual_ncr_decisions', 'site_manual_ncr_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR history is immutable'");
        }
        DB::unprepared("CREATE TRIGGER site_manual_ncrs_immutable_delete BEFORE DELETE ON site_manual_ncrs FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR history is immutable'");
    }

    public function down(): void
    {
        foreach (['site_manual_ncrs', 'site_manual_ncr_responses', 'site_manual_ncr_decisions', 'site_manual_ncr_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_manual_ncr_commands');
        Schema::dropIfExists('site_manual_ncr_decisions');
        Schema::dropIfExists('site_manual_ncr_responses');
        Schema::dropIfExists('site_manual_ncrs');
    }
};
