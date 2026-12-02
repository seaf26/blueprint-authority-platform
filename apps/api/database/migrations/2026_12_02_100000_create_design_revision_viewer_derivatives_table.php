<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One converted viewer copy per immutable FileVersion + checksum (spec 300). The row tracks the
        // conversion lifecycle only; it never stores credentials, tokens or file bytes.
        Schema::create('design_revision_viewer_derivatives', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'drvd_project_fk')->restrictOnDelete();
            $table->uuid('drawing_id');
            $table->uuid('revision_id');
            $table->uuid('file_version_id');
            $table->char('checksum_sha256', 64);
            $table->string('object_version_id');
            $table->string('status', 16);
            $table->text('autodesk_urn')->nullable();
            $table->string('failure_code', 64)->nullable();
            $table->uuid('requested_by_customer_account_id');
            $table->uuid('company_id');
            $table->timestampsTz();

            $table->unique(['file_version_id', 'checksum_sha256'], 'drvd_file_version_checksum_unique');
            $table->index(['project_id', 'revision_id'], 'drvd_revision_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_revision_viewer_derivatives');
    }
};
