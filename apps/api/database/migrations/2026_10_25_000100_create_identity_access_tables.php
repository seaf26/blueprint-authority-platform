<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('companies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('label');
            $table->json('company_types');
            $table->string('status');
            $table->unsignedInteger('record_version');
            $table->timestamps();
        });

        Schema::create('customer_accounts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('label');
            $table->string('status');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index('company_id');
        });

        Schema::create('scoped_access_grants', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('role_id');
            $table->json('permission_ids');
            $table->string('scope_kind');
            $table->uuid('scope_company_id')->nullable();
            $table->uuid('scope_project_id')->nullable();
            $table->uuid('scope_tender_id')->nullable();
            $table->uuid('scope_contract_id')->nullable();
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            $table->uuid('grantor_customer_account_id');
            $table->unsignedInteger('grant_version');
            $table->unsignedInteger('record_version');
            $table->string('status');
            $table->timestampTz('revoked_at')->nullable();
            $table->timestamps();
            $table->index(['customer_account_id', 'status', 'effective_from', 'effective_until'], 'scoped_grant_current_lookup');
            $table->index(['scope_project_id', 'scope_tender_id'], 'scoped_grant_tender_lookup');
            $table->index(['scope_project_id', 'scope_contract_id'], 'scoped_grant_resource_lookup');
        });

        Schema::create('identity_access_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action');
            $table->foreignUuid('scoped_access_grant_id')->constrained('scoped_access_grants')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->uuid('company_id');
            $table->uuid('project_id')->nullable();
            $table->uuid('tender_id')->nullable();
            $table->uuid('contract_id')->nullable();
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestamps();
            $table->index(['company_id', 'occurred_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('identity_access_audits');
        Schema::dropIfExists('scoped_access_grants');
        Schema::dropIfExists('customer_accounts');
        Schema::dropIfExists('companies');
    }
};
