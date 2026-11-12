<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_concept_submissions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->unsignedInteger('sequence');
            $table->uuid('file_version_id')->unique();
            $table->unsignedInteger('business_version');
            $table->string('filename', 255);
            $table->string('media_type', 255);
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'design_concept_submit_actor_fk')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->timestampTz('submitted_at');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();

            $table->unique(['project_id', 'sequence'], 'design_concept_project_sequence_unique');
            $table->index(['project_id', 'submitted_at'], 'design_concept_project_history_lookup');
        });

        Schema::create('design_concept_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('submission_id')->unique()->constrained('design_concept_submissions')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->unsignedInteger('business_version');
            $table->string('decision', 16);
            $table->foreignUuid('decided_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('decided_by_company_id');
            $table->string('role_reference', 80);
            $table->timestampTz('decided_at');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();

            $table->index(['project_id', 'decided_at'], 'design_concept_decision_project_history_lookup');
        });

        Schema::create('design_transmittal_concept_links', function (Blueprint $table): void {
            $table->foreignUuid('transmittal_id')->primary()->constrained('design_transmittals')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('submission_id')->constrained('design_concept_submissions')->restrictOnDelete();
            $table->foreignUuid('decision_id')->constrained('design_concept_decisions')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->unsignedInteger('business_version');
            $table->timestampTz('linked_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_transmittal_concept_links');
        Schema::dropIfExists('design_concept_decisions');
        Schema::dropIfExists('design_concept_submissions');
    }
};
