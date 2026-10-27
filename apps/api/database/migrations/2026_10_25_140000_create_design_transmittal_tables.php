<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_transmittals', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('consultant_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('recipient_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('created_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->json('included_revision_snapshot');
            $table->uuid('cover_letter_file_version_id')->nullable()->unique();
            $table->json('cover_letter_evidence_ref')->nullable();
            $table->string('status', 24);
            $table->string('issue_number', 32)->nullable();
            $table->foreignUuid('issued_by_customer_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('sent_at')->nullable();
            $table->uuid('create_command_id')->unique();
            $table->char('create_command_fingerprint', 64);
            $table->uuid('issue_command_id')->nullable()->unique();
            $table->char('issue_command_fingerprint', 64)->nullable();
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->timestamps();

            $table->unique(['project_id', 'issue_number'], 'design_transmittal_project_number_unique');
            $table->index(['project_id', 'status', 'created_at'], 'design_transmittal_project_status_lookup');
        });

        Schema::create('design_transmittal_number_sequences', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->primary()->constrained('projects')->cascadeOnDelete();
            $table->unsignedInteger('next_ordinal');
            $table->timestamps();
        });

        Schema::create('design_transmittal_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->foreignUuid('transmittal_id')->constrained('design_transmittals')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_transmittal_commands');
        Schema::dropIfExists('design_transmittal_number_sequences');
        Schema::dropIfExists('design_transmittals');
    }
};
