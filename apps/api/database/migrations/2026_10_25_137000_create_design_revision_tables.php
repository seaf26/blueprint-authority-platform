<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_revision_reservations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('design_drawings')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->string('revision_code', 64);
            $table->string('revision_code_normalized', 64);
            $table->foreignUuid('reserved_by_customer_account_id')->constrained('customer_accounts', 'id', 'drr_reserved_by_fk')->restrictOnDelete();
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->string('status', 32);
            $table->unsignedInteger('record_version');
            $table->timestampTz('reserved_at');
            $table->timestamps();

            $table->unique(['drawing_id', 'revision_code_normalized'], 'design_revision_reservation_code_unique');
            $table->index(['project_id', 'drawing_id', 'status'], 'design_revision_reservation_lookup');
        });

        Schema::create('design_drawing_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('design_drawings')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->string('revision_code', 64);
            $table->string('revision_code_normalized', 64);
            // Evidence owns this immutable FileVersion. Avoid a cross-module foreign key/write dependency.
            $table->uuid('file_version_id')->unique();
            $table->json('evidence_ref');
            $table->foreignUuid('recorded_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('uploader_company_id');
            $table->string('status', 32);
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('recorded_at');
            $table->timestamps();

            $table->unique(['drawing_id', 'revision_code_normalized'], 'design_drawing_revision_code_unique');
            $table->index(['project_id', 'discipline', 'recorded_at'], 'design_drawing_revision_scope_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_drawing_revisions');
        Schema::dropIfExists('design_revision_reservations');
    }
};
