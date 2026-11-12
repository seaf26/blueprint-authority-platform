<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_manual_ncr_deadline_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'smndr_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'smndr_contract_fk')->restrictOnDelete();
            $table->foreignUuid('ncr_id')->constrained('site_manual_ncrs', 'id', 'smndr_ncr_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->unsignedInteger('business_version');
            $table->timestampTz('previous_deadline_at');
            $table->timestampTz('revised_deadline_at');
            $table->text('reason');
            $table->string('authority_role', 64);
            $table->foreignUuid('decided_by_customer_account_id')->constrained('customer_accounts', 'id', 'smndr_actor_fk')->restrictOnDelete();
            $table->uuid('decided_by_company_id');
            $table->timestampTz('decided_at');
            $table->timestampTz('created_at');
            $table->unique(['ncr_id', 'business_version'], 'smndr_ncr_version_uq');
            $table->index(['contract_id', 'ncr_id', 'business_version'], 'smndr_contract_ncr_version_idx');
        });

        DB::unprepared("CREATE TRIGGER site_manual_ncr_deadline_revisions_immutable_update BEFORE UPDATE ON site_manual_ncr_deadline_revisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR deadline revision history is immutable'");
        DB::unprepared("CREATE TRIGGER site_manual_ncr_deadline_revisions_immutable_delete BEFORE DELETE ON site_manual_ncr_deadline_revisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site NCR deadline revision history is immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_manual_ncr_deadline_revisions_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_manual_ncr_deadline_revisions_immutable_delete');
        Schema::dropIfExists('site_manual_ncr_deadline_revisions');
    }
};
