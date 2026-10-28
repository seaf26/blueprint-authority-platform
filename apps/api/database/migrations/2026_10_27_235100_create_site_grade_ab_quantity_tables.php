<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_inspection_grade_ab_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests', 'id', 'sigab_ir_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigab_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sigab_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contract_work_item_id')->constrained('contract_work_items', 'id', 'sigab_item_fk')->restrictOnDelete();
            $table->foreignUuid('site_contractor_drawing_id')->constrained('site_contractor_drawings', 'id', 'sigab_drawing_fk')->restrictOnDelete();
            $table->unsignedInteger('drawing_business_version');
            $table->foreignUuid('inspected_by_customer_account_id')->constrained('customer_accounts', 'id', 'sigab_inspector_fk')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments', 'id', 'sigab_appointment_fk')->restrictOnDelete();
            $table->char('grade', 1);
            $table->string('outcome_state', 32);
            $table->text('reason')->nullable();
            $table->text('condition_description')->nullable();
            $table->uuid('condition_responsible_company_id')->nullable();
            $table->string('condition_status', 16)->nullable();
            $table->json('inspection_photo_evidence_refs');
            $table->timestampTz('inspected_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->foreign('condition_responsible_company_id', 'sigab_condition_company_fk')->references('id')->on('companies')->restrictOnDelete();
        });

        Schema::create('site_accepted_quantities', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('grade_ab_decision_id')->unique()->constrained('site_inspection_grade_ab_decisions', 'id', 'saq_decision_fk')->restrictOnDelete();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests', 'id', 'saq_ir_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'saq_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'saq_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contract_work_item_id')->constrained('contract_work_items', 'id', 'saq_item_fk')->restrictOnDelete();
            $table->uuid('source_file_version_id');
            $table->string('source_locator', 255);
            $table->decimal('contracted_quantity', 30, 9);
            $table->decimal('verified_quantity', 30, 9);
            $table->string('unit', 32);
            $table->foreignUuid('accepted_by_customer_account_id')->constrained('customer_accounts', 'id', 'saq_actor_fk')->restrictOnDelete();
            $table->timestampTz('accepted_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->index(['contract_id', 'contract_business_version', 'contract_work_item_id'], 'saq_remaining_lookup');
        });

        Schema::create('site_inspection_grade_ab_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('grade_ab_decision_id')->constrained('site_inspection_grade_ab_decisions', 'id', 'sigabc_decision_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigabc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sigabc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_grade_ab_decision_validate_insert BEFORE INSERT ON site_inspection_grade_ab_decisions FOR EACH ROW BEGIN IF NEW.grade NOT IN ('A','B') OR (NEW.grade = 'A' AND (NEW.condition_description IS NOT NULL OR NEW.condition_status IS NOT NULL OR NEW.condition_responsible_company_id IS NOT NULL OR NEW.outcome_state <> 'accepted')) OR (NEW.grade = 'B' AND (NEW.condition_description IS NULL OR NOT (NEW.condition_status <=> 'open') OR NEW.condition_responsible_company_id IS NULL OR NEW.outcome_state <> 'accepted-with-conditions')) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade A/B decision facts are inconsistent'; END IF; END");
        DB::unprepared("CREATE TRIGGER site_accepted_quantity_validate_insert BEFORE INSERT ON site_accepted_quantities FOR EACH ROW BEGIN IF NEW.contracted_quantity <= 0 OR NEW.verified_quantity <= 0 OR NEW.verified_quantity > NEW.contracted_quantity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Accepted Site quantity must be positive and at most its signed Contract quantity'; END IF; END");
        foreach (['site_inspection_grade_ab_decisions', 'site_accepted_quantities', 'site_inspection_grade_ab_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site accepted grade/quantity history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site accepted grade/quantity history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['site_inspection_grade_ab_decisions', 'site_accepted_quantities', 'site_inspection_grade_ab_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_ab_decision_validate_insert');
        DB::unprepared('DROP TRIGGER IF EXISTS site_accepted_quantity_validate_insert');
        Schema::dropIfExists('site_inspection_grade_ab_commands');
        Schema::dropIfExists('site_accepted_quantities');
        Schema::dropIfExists('site_inspection_grade_ab_decisions');
    }
};
