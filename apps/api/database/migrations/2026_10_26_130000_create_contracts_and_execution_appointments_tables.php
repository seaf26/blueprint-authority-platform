<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contracts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('awarded_company_id')->constrained('companies')->restrictOnDelete();
            // The exact Tender package and accepted LOA are cross-module references.
            $table->uuid('tender_package_id');
            $table->unsignedInteger('tender_business_version');
            $table->json('accepted_loa_ref');
            // Controlled Evidence owns the immutable file version.
            $table->uuid('terms_file_version_id');
            $table->enum('state', ['Draft', 'Active']);
            $table->enum('programme_status', ['PendingApproval', 'BaselineLocked']);
            $table->enum('site_activation', ['Locked', 'Available']);
            $table->json('required_handover_ref')->nullable();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['project_id', 'state'], 'contracts_project_state_idx');
            $table->index(['awarded_company_id', 'state'], 'contracts_awarded_state_idx');
        });

        Schema::create('execution_appointments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            $table->enum('status', ['active', 'revoked']);
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['contract_id', 'company_id', 'status'], 'exec_appt_scope_status_idx');
            $table->index(['project_id', 'contract_id', 'effective_from', 'effective_until'], 'exec_appt_effective_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('execution_appointments');
        Schema::dropIfExists('contracts');
    }
};
