<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Site paper forms (owner request 2026-12-08: match the AMC forms and print them as PDF). One row per filled form of
 * any type in App\Modules\Site\Forms\SiteFormCatalogue. The opening party fills "content" and submits it (the form then
 * gets its running number on the contract for its type); the other party answers in "reply"; for some types the
 * opener closes it in "close". Each part keeps who did it and when.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_forms', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->string('form_type', 60);
            $table->unsignedInteger('form_number')->nullable();
            $table->string('state', 20);
            $table->string('opener_party', 20);
            $table->json('content');
            $table->json('reply')->nullable();
            $table->json('close')->nullable();
            $table->uuid('created_by_customer_account_id');
            $table->uuid('created_by_company_id');
            $table->timestampTz('submitted_at')->nullable();
            $table->uuid('replied_by_customer_account_id')->nullable();
            $table->uuid('replied_by_company_id')->nullable();
            $table->timestampTz('replied_at')->nullable();
            $table->uuid('closed_by_customer_account_id')->nullable();
            $table->uuid('closed_by_company_id')->nullable();
            $table->timestampTz('closed_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['contract_id', 'form_type', 'form_number'], 'site_forms_contract_type_number_unique');
            $table->index(['contract_id', 'form_type', 'state'], 'site_forms_contract_type_state_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_forms');
    }
};
