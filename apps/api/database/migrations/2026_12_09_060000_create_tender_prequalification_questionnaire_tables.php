<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Pre-qualification questions per tender and each registered contractor's answers (spec 345). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_prequalification_questionnaires', function (Blueprint $table): void {
            $table->uuid('tender_package_id')->primary();
            $table->uuid('project_id')->index();
            $table->json('questions');
            $table->unsignedInteger('record_version');
            $table->uuid('updated_by_account_id')->nullable();
            $table->uuid('updated_by_company_id')->nullable();
            $table->timestamps();
        });

        Schema::create('tender_prequalification_answers', function (Blueprint $table): void {
            $table->uuid('registration_id')->primary();
            $table->uuid('tender_package_id')->index();
            $table->uuid('company_id');
            $table->json('answers');
            $table->unsignedInteger('record_version');
            $table->uuid('updated_by_account_id')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_prequalification_answers');
        Schema::dropIfExists('tender_prequalification_questionnaires');
    }
};
