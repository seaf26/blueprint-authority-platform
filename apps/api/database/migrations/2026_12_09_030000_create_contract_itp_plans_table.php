<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Inspection and Test Plan for a contract (spec 341). The consultant's site or resident engineer writes a draft and
 * issues it; issuing a new version marks the previous one superseded and keeps it. Each row holds the whole plan: its
 * lines (what to check, on which BOQ scope, how often, hold or witness point) are a JSON list checked by
 * App\Modules\Site\Itp\SiteItpLines. At most one draft per contract is enforced by the service.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_itp_plans', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('version_number');
            $table->string('state', 20);
            $table->string('title', 200);
            $table->json('lines');
            $table->uuid('created_by_customer_account_id');
            $table->uuid('created_by_company_id');
            $table->uuid('issued_by_customer_account_id')->nullable();
            $table->uuid('issued_by_company_id')->nullable();
            $table->timestampTz('issued_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['contract_id', 'version_number'], 'contract_itp_plans_contract_version_unique');
            $table->index(['contract_id', 'state'], 'contract_itp_plans_contract_state_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_itp_plans');
    }
};
