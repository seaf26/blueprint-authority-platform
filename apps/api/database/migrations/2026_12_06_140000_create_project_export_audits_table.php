<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Owner decision 2026-12-06 (reports and exports): every download of a project-wide list is recorded once,
        // append-only, and shown in the project activity log under the phase the list belongs to.
        Schema::create('project_export_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('phase', 16);
            $table->string('action', 64);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('contract_id')->nullable();
            $table->uuid('record_id');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['project_id', 'occurred_at'], 'project_export_audits_project_time');
        });

        if (DB::getDriverName() === 'mysql') {
            DB::unprepared("CREATE TRIGGER project_export_audits_immutable_update BEFORE UPDATE ON project_export_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project export history is immutable'");
            DB::unprepared("CREATE TRIGGER project_export_audits_immutable_delete BEFORE DELETE ON project_export_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project export history is immutable'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::unprepared('DROP TRIGGER IF EXISTS project_export_audits_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS project_export_audits_immutable_delete');
        }
        Schema::dropIfExists('project_export_audits');
    }
};
