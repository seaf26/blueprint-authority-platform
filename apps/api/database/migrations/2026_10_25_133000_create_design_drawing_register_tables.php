<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_discipline_assignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->string('status', 16);
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->unique(['project_id', 'customer_account_id', 'discipline'], 'design_discipline_assignment_unique');
            $table->index(['project_id', 'discipline', 'status'], 'design_discipline_assignment_lookup');
        });

        Schema::create('design_drawings', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->string('drawing_number', 128);
            $table->string('drawing_number_normalized', 128);
            $table->string('title', 255);
            $table->string('drawing_type', 128);
            $table->string('scale', 64)->nullable();
            $table->string('status', 24);
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('registered_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->timestampTz('registered_at');
            $table->timestamps();

            $table->unique(['project_id', 'drawing_number_normalized'], 'design_project_drawing_number_unique');
            $table->index(['project_id', 'discipline', 'status'], 'design_project_discipline_status_lookup');
        });

        Schema::create('design_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 96);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('record_id');
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');

            $table->index(['project_id', 'occurred_at'], 'design_audit_project_time_lookup');
            $table->index(['record_id', 'action'], 'design_audit_record_action_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_audits');
        Schema::dropIfExists('design_drawings');
        Schema::dropIfExists('design_discipline_assignments');
    }
};
