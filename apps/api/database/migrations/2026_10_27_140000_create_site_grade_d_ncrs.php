<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_inspection_grade_d_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests', 'id', 'sigd_ir_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigd_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sigd_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('site_contractor_drawing_id')->constrained('site_contractor_drawings', 'id', 'sigd_drawing_fk')->restrictOnDelete();
            $table->unsignedInteger('drawing_business_version');
            $table->foreignUuid('inspected_by_customer_account_id')->constrained('customer_accounts', 'id', 'sigd_inspector_fk')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments', 'id', 'sigd_appointment_fk')->restrictOnDelete();
            $table->text('reason');
            $table->json('inspection_photo_evidence_refs');
            $table->timestampTz('inspected_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();
        });

        Schema::create('site_ncrs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('grade_d_decision_id')->unique()->constrained('site_inspection_grade_d_decisions', 'id', 'sncr_grade_d_fk')->restrictOnDelete();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests', 'id', 'sncr_ir_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sncr_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sncr_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contract_work_item_id')->constrained('contract_work_items', 'id', 'sncr_work_item_fk')->restrictOnDelete();
            $table->foreignUuid('site_contractor_drawing_id')->constrained('site_contractor_drawings', 'id', 'sncr_drawing_fk')->restrictOnDelete();
            $table->unsignedInteger('drawing_business_version');
            $table->string('discipline', 32);
            $table->string('location_grid', 128);
            $table->text('reason');
            $table->json('inspection_photo_evidence_refs');
            $table->foreignUuid('issued_by_customer_account_id')->constrained('customer_accounts', 'id', 'sncr_issuer_fk')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->timestampTz('issued_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();
        });

        Schema::create('site_inspection_grade_d_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('grade_d_decision_id')->constrained('site_inspection_grade_d_decisions', 'id', 'sigdc_decision_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigdc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sigdc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        foreach (['site_inspection_grade_d_decisions', 'site_ncrs', 'site_inspection_grade_d_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade D history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade D history is immutable'");
        }

        DB::unprepared("CREATE TRIGGER site_inspection_request_source_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.predecessor_inspection_request_id <=> OLD.predecessor_inspection_request_id) OR NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.contract_id <=> OLD.contract_id) OR NOT (NEW.contract_business_version <=> OLD.contract_business_version) OR NOT (NEW.handover_id <=> OLD.handover_id) OR NOT (NEW.handover_revision_id <=> OLD.handover_revision_id) OR NOT (NEW.handover_business_version <=> OLD.handover_business_version) OR NOT (NEW.contract_work_item_id <=> OLD.contract_work_item_id) OR NOT (NEW.site_contractor_drawing_id <=> OLD.site_contractor_drawing_id) OR NOT (NEW.drawing_business_version <=> OLD.drawing_business_version) OR NOT (NEW.evidence_refs <=> OLD.evidence_refs) OR NOT (NEW.location_grid <=> OLD.location_grid) OR NOT (NEW.activity <=> OLD.activity) OR NOT (NEW.discipline <=> OLD.discipline) OR NOT (NEW.inspection_type <=> OLD.inspection_type) OR NOT (NEW.submitted_by_customer_account_id <=> OLD.submitted_by_customer_account_id) OR NOT (NEW.due_at <=> OLD.due_at) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection source facts are immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_request_source_immutable_update');
        foreach (['site_inspection_grade_d_decisions', 'site_ncrs', 'site_inspection_grade_d_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_inspection_grade_d_commands');
        Schema::dropIfExists('site_ncrs');
        Schema::dropIfExists('site_inspection_grade_d_decisions');
    }
};
