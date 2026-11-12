<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_consultant_sla_breaches', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments')->restrictOnDelete();
            $table->uuid('responsible_company_id');
            $table->timestampTz('submitted_at');
            $table->timestampTz('original_due_at');
            $table->timestampTz('adjusted_due_at');
            $table->timestampTz('escalation_due_at');
            $table->timestampTz('recorded_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'recorded_at'], 'site_consultant_sla_breach_lookup');
        });

        DB::unprepared("CREATE TRIGGER site_consultant_sla_breaches_immutable_update BEFORE UPDATE ON site_consultant_sla_breaches FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site consultant SLA breach history is immutable'");
        DB::unprepared("CREATE TRIGGER site_consultant_sla_breaches_immutable_delete BEFORE DELETE ON site_consultant_sla_breaches FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site consultant SLA breach history is immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_consultant_sla_breaches_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_consultant_sla_breaches_immutable_delete');
        Schema::dropIfExists('site_consultant_sla_breaches');
    }
};
