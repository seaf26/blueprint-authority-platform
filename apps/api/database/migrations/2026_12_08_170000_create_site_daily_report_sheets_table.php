<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The paper-form details of a daily report (owner request 2026-12-08: match the AMC "تقرير متابعة الأعمال" sheet):
 * weather choice, temperature, humidity, activities with place and hours, materials delivered, management and site
 * workers by job, equipment with count and place, and notes. Kept beside the report, keyed by its id, because the
 * report's own request shape is part of the owner-accepted Site contract. Saved by the report's author while the
 * report is a draft (or not yet saved); locked once the report is issued.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_daily_report_sheets', function (Blueprint $table): void {
            $table->uuid('daily_report_id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->uuid('author_customer_account_id');
            $table->uuid('author_company_id');
            $table->json('content');
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->index(['contract_id', 'author_customer_account_id'], 'site_daily_sheet_contract_author_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_daily_report_sheets');
    }
};
