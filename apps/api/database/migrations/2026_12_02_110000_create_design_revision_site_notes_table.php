<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 300 phase 2: a note pinned to one exact Design revision for the site engineer's attention.
        // Text and pin are written once; a note is only ever withdrawn (with a reason), never edited or deleted.
        Schema::create('design_revision_site_notes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'drsn_project_fk')->restrictOnDelete();
            $table->uuid('drawing_id');
            $table->uuid('revision_id');
            $table->uuid('command_id');
            $table->string('category', 24);
            $table->string('title', 120);
            $table->text('body');
            $table->json('anchor')->nullable();
            $table->string('status', 12);
            $table->uuid('created_by_customer_account_id');
            $table->uuid('company_id');
            $table->uuid('withdrawn_by_customer_account_id')->nullable();
            $table->timestampTz('withdrawn_at')->nullable();
            $table->text('withdraw_reason')->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestampsTz();

            $table->unique(['project_id', 'command_id'], 'drsn_command_unique');
            $table->index(['project_id', 'revision_id', 'created_at'], 'drsn_revision_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_revision_site_notes');
    }
};
