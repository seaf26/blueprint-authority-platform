<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->foreignUuid('linked_rfi_answer_id')->nullable()->after('site_contractor_drawing_id')
                ->constrained('site_rfi_answers', 'id', 'sir_rfi_answer_fk')->restrictOnDelete();
            $table->unsignedInteger('linked_rfi_answer_business_version')->nullable()->after('linked_rfi_answer_id');
        });

        DB::statement('ALTER TABLE site_inspection_requests ADD CONSTRAINT site_ir_rfi_link_version_pair CHECK ((linked_rfi_answer_id IS NULL AND linked_rfi_answer_business_version IS NULL) OR (linked_rfi_answer_id IS NOT NULL AND linked_rfi_answer_business_version > 0))');
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_request_source_immutable_update');
        DB::unprepared("CREATE TRIGGER site_inspection_request_source_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.predecessor_inspection_request_id <=> OLD.predecessor_inspection_request_id) OR NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.contract_id <=> OLD.contract_id) OR NOT (NEW.contract_business_version <=> OLD.contract_business_version) OR NOT (NEW.handover_id <=> OLD.handover_id) OR NOT (NEW.handover_revision_id <=> OLD.handover_revision_id) OR NOT (NEW.handover_business_version <=> OLD.handover_business_version) OR NOT (NEW.contract_work_item_id <=> OLD.contract_work_item_id) OR NOT (NEW.site_contractor_drawing_id <=> OLD.site_contractor_drawing_id) OR NOT (NEW.linked_rfi_answer_id <=> OLD.linked_rfi_answer_id) OR NOT (NEW.linked_rfi_answer_business_version <=> OLD.linked_rfi_answer_business_version) OR NOT (NEW.drawing_business_version <=> OLD.drawing_business_version) OR NOT (NEW.evidence_refs <=> OLD.evidence_refs) OR NOT (NEW.location_grid <=> OLD.location_grid) OR NOT (NEW.activity <=> OLD.activity) OR NOT (NEW.discipline <=> OLD.discipline) OR NOT (NEW.inspection_type <=> OLD.inspection_type) OR NOT (NEW.submitted_by_customer_account_id <=> OLD.submitted_by_customer_account_id) OR NOT (NEW.due_at <=> OLD.due_at) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection source facts are immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_request_source_immutable_update');
        DB::statement('ALTER TABLE site_inspection_requests DROP CHECK site_ir_rfi_link_version_pair');
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->dropForeign('sir_rfi_answer_fk');
            $table->dropColumn(['linked_rfi_answer_business_version', 'linked_rfi_answer_id']);
        });
        DB::unprepared("CREATE TRIGGER site_inspection_request_source_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.predecessor_inspection_request_id <=> OLD.predecessor_inspection_request_id) OR NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.contract_id <=> OLD.contract_id) OR NOT (NEW.contract_business_version <=> OLD.contract_business_version) OR NOT (NEW.handover_id <=> OLD.handover_id) OR NOT (NEW.handover_revision_id <=> OLD.handover_revision_id) OR NOT (NEW.handover_business_version <=> OLD.handover_business_version) OR NOT (NEW.contract_work_item_id <=> OLD.contract_work_item_id) OR NOT (NEW.site_contractor_drawing_id <=> OLD.site_contractor_drawing_id) OR NOT (NEW.drawing_business_version <=> OLD.drawing_business_version) OR NOT (NEW.evidence_refs <=> OLD.evidence_refs) OR NOT (NEW.location_grid <=> OLD.location_grid) OR NOT (NEW.activity <=> OLD.activity) OR NOT (NEW.discipline <=> OLD.discipline) OR NOT (NEW.inspection_type <=> OLD.inspection_type) OR NOT (NEW.submitted_by_customer_account_id <=> OLD.submitted_by_customer_account_id) OR NOT (NEW.due_at <=> OLD.due_at) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection source facts are immutable'; END IF; END");
    }
};
