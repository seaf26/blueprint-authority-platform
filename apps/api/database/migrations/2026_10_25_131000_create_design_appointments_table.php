<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_appointments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('consultant_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('source_agreement_ref');
            $table->string('source_ref');
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            // Lifecycle values remain source-owned; only an active appointment authorizes access.
            $table->string('status');
            $table->json('authorised_role_ids');
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['consultant_company_id', 'project_id', 'status', 'effective_from', 'effective_until'], 'design_appointment_access_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_appointments');
    }
};
