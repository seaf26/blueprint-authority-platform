<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Site owns the Contractor's drawing submittal and its approval. The
        // Design revision and both immutable FileVersion IDs remain references
        // to their owning modules; no cross-module foreign keys are created.
        Schema::create('site_contractor_drawings', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('contractor_company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('design_drawing_id');
            $table->uuid('design_revision_id');
            $table->unsignedInteger('design_revision_business_version');
            $table->uuid('design_file_version_id');
            $table->uuid('file_version_id');
            $table->json('evidence_ref');
            $table->string('discipline', 32);
            $table->string('drawing_number', 128);
            $table->string('title', 255);
            $table->string('status', 32);
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'scd_submitter_fk')->restrictOnDelete();
            $table->foreignUuid('reviewed_by_customer_account_id')->nullable()->constrained('customer_accounts', 'id', 'scd_reviewer_fk')->restrictOnDelete();
            $table->text('review_reason')->nullable();
            $table->timestampTz('submitted_at');
            $table->timestampTz('reviewed_at')->nullable();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'status'], 'site_drawing_review_queue_lookup');
            $table->index(['design_drawing_id', 'design_revision_id', 'status'], 'site_drawing_design_source_lookup');
        });

        Schema::create('site_inspection_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->uuid('handover_id');
            $table->foreignUuid('handover_revision_id')->constrained('contract_site_handover_revisions')->restrictOnDelete();
            $table->unsignedInteger('handover_business_version');
            $table->foreignUuid('contract_work_item_id')->constrained('contract_work_items')->restrictOnDelete();
            $table->foreignUuid('site_contractor_drawing_id')->constrained('site_contractor_drawings')->restrictOnDelete();
            $table->unsignedInteger('drawing_business_version');
            $table->string('location_grid', 128);
            $table->string('activity', 255);
            $table->string('discipline', 32);
            $table->string('inspection_type', 32);
            $table->string('state', 32);
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'sir_submitter_fk')->restrictOnDelete();
            $table->timestampTz('submitted_at');
            $table->timestampTz('due_at')->nullable();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'state', 'submitted_at'], 'site_ir_open_queue_lookup');
        });

        Schema::create('site_inspection_claims', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->unique()->constrained('site_inspection_requests')->restrictOnDelete();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('consultant_company_id');
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments')->restrictOnDelete();
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('claimed_at');
            $table->unsignedInteger('record_version');
            $table->timestamps();
        });

        Schema::create('site_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 96);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('record_id');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');

            $table->index(['project_id', 'occurred_at'], 'site_audit_project_time_lookup');
            $table->index(['record_id', 'action'], 'site_audit_record_action_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_audits');
        Schema::dropIfExists('site_inspection_claims');
        Schema::dropIfExists('site_inspection_requests');
        Schema::dropIfExists('site_contractor_drawings');
    }
};
