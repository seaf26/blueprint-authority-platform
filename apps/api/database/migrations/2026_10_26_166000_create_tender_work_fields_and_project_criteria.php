<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_work_fields', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('code', 64)->unique();
            $table->string('label', 160);
            $table->boolean('active')->default(true);
            $table->timestamps();
        });

        Schema::table('tender_packages', function (Blueprint $table): void {
            $table->foreignUuid('work_field_id')->nullable()->after('project_id')
                ->constrained('tender_work_fields')->restrictOnDelete();
            $table->index(['project_id', 'work_field_id'], 'tender_package_project_field_idx');
        });

        Schema::create('tender_project_field_criteria', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('work_field_id')->constrained('tender_work_fields')->restrictOnDelete();
            $table->uuid('criteria_id');
            $table->unsignedInteger('criteria_version');
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->primary(['project_id', 'work_field_id'], 'tender_project_field_criteria_pk');
            $table->foreign(['criteria_id', 'criteria_version'], 'tender_project_field_criteria_standard_fk')
                ->references(['id', 'version'])->on('tender_qualification_criteria_standards')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_project_field_criteria');
        Schema::table('tender_packages', function (Blueprint $table): void {
            $table->dropIndex('tender_package_project_field_idx');
            $table->dropConstrainedForeignId('work_field_id');
        });
        Schema::dropIfExists('tender_work_fields');
    }
};
