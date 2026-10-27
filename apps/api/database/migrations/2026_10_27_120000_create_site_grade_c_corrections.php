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
            $table->uuid('predecessor_inspection_request_id')->nullable()->after('id');
            $table->foreign('predecessor_inspection_request_id', 'sir_predecessor_fk')
                ->references('id')->on('site_inspection_requests')->restrictOnDelete();
        });

        Schema::create('site_inspection_grade_c_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->constrained('site_inspection_requests', 'id', 'sigc_ir_fk')->restrictOnDelete();
            $table->foreignUuid('correction_inspection_request_id')->constrained('site_inspection_requests', 'id', 'sigc_correction_ir_fk')->restrictOnDelete();
            $table->unique('inspection_request_id', 'sigc_ir_unique');
            $table->unique('correction_inspection_request_id', 'sigc_correction_ir_unique');
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigc_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sigc_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('site_contractor_drawing_id')->constrained('site_contractor_drawings', 'id', 'sigc_drawing_fk')->restrictOnDelete();
            $table->unsignedInteger('drawing_business_version');
            $table->foreignUuid('inspected_by_customer_account_id')->constrained('customer_accounts', 'id', 'sigc_inspector_fk')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments', 'id', 'sigc_appointment_fk')->restrictOnDelete();
            $table->text('reason');
            $table->json('inspection_photo_evidence_refs');
            $table->timestampTz('inspected_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();
        });

        Schema::create('site_inspection_grade_c_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('grade_c_decision_id')->constrained('site_inspection_grade_c_decisions', 'id', 'sigcc_decision_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sigcc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sigcc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_grade_c_decision_no_update BEFORE UPDATE ON site_inspection_grade_c_decisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade C decisions are immutable'");
        DB::unprepared("CREATE TRIGGER site_grade_c_decision_no_delete BEFORE DELETE ON site_inspection_grade_c_decisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade C decisions are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_c_decision_no_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_c_decision_no_update');
        Schema::dropIfExists('site_inspection_grade_c_commands');
        Schema::dropIfExists('site_inspection_grade_c_decisions');
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->dropForeign('sir_predecessor_fk');
            $table->dropColumn('predecessor_inspection_request_id');
        });
    }
};
