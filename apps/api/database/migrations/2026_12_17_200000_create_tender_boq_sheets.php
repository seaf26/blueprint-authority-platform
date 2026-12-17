<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 358 part 1: the owner's BOQ sheet (مقايسة), built in the app before a tender is published. Sections and lines are
 * kept as one JSON document with stable line ids; "issued" keeps the exact copy that became the tender's BOQ file.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_boq_sheets', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('owner_company_id');
            $table->string('title', 200);
            $table->char('currency', 3);
            $table->json('sections');
            $table->unsignedInteger('record_version');
            $table->uuid('issued_file_version_id')->nullable()->unique();
            $table->json('issued_sections')->nullable();
            $table->timestamp('issued_at')->nullable();
            $table->uuid('created_by_account_id');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->index(['project_id', 'updated_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_boq_sheets');
    }
};
