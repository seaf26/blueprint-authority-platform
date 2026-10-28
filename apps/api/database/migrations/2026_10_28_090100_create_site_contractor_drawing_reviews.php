<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_contractor_drawing_reviews', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('drawing_id')->unique()->constrained('site_contractor_drawings', 'id', 'scdr_drawing_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'scdr_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'scdr_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->uuid('series_id');
            $table->unsignedInteger('series_revision');
            $table->unsignedInteger('submitted_business_version');
            $table->string('decision', 32);
            $table->text('reason');
            $table->foreignUuid('reviewer_customer_account_id')->constrained('customer_accounts', 'id', 'scdr_reviewer_fk')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments', 'id', 'scdr_appointment_fk')->restrictOnDelete();
            $table->timestampTz('decided_at');
            $table->unsignedInteger('business_version');
            $table->timestampTz('created_at');

            $table->unique(['series_id', 'series_revision'], 'scdr_series_revision_unique');
            $table->index(['contract_id', 'decision'], 'scdr_contract_decision_lookup');
        });

        Schema::table('site_contractor_drawings', function (Blueprint $table): void {
            $table->foreignUuid('parent_review_id')->nullable()->after('series_revision');
            $table->unique('parent_review_id');
            $table->foreign('parent_review_id', 'scd_parent_review_fk')
                ->references('id')->on('site_contractor_drawing_reviews')->restrictOnDelete();
        });

        DB::unprepared("CREATE TRIGGER site_contractor_drawing_review_immutable_update BEFORE UPDATE ON site_contractor_drawing_reviews FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Contractor drawing reviews are immutable'");
        DB::unprepared("CREATE TRIGGER site_contractor_drawing_review_immutable_delete BEFORE DELETE ON site_contractor_drawing_reviews FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Contractor drawing reviews are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_contractor_drawing_review_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_contractor_drawing_review_immutable_delete');
        Schema::table('site_contractor_drawings', function (Blueprint $table): void {
            $table->dropForeign('scd_parent_review_fk');
            $table->dropUnique('site_contractor_drawings_parent_review_id_unique');
            $table->dropColumn('parent_review_id');
        });
        Schema::dropIfExists('site_contractor_drawing_reviews');
    }
};
