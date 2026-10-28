<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('owner_administrator_appointments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('status', 16);
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['customer_account_id', 'owner_company_id', 'status', 'effective_from', 'effective_until'], 'owner_administrator_current_lookup');
        });

        Schema::create('owner_grant_delegations', function (Blueprint $table): void {
            $table->string('id', 128)->primary();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('target_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('target_role_id', 96);
            $table->string('scope_kind', 16);
            $table->uuid('scope_company_id')->nullable();
            $table->uuid('scope_project_id')->nullable();
            $table->uuid('scope_tender_id')->nullable();
            $table->uuid('scope_contract_id')->nullable();
            $table->string('status', 16);
            $table->timestampTz('effective_from');
            $table->timestampTz('effective_until');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['actor_customer_account_id', 'target_company_id', 'target_role_id', 'status'], 'owner_grant_delegation_lookup');
            $table->index(['scope_project_id', 'scope_tender_id', 'scope_contract_id'], 'owner_grant_delegation_scope_lookup');
        });

        Schema::create('external_staff_nominations', function (Blueprint $table): void {
            $table->string('id', 128)->primary();
            $table->foreignUuid('nominator_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('target_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('target_company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('project_id');
            $table->string('status', 16);
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['target_customer_account_id', 'target_company_id', 'project_id', 'status'], 'external_staff_nomination_lookup');
        });

        Schema::create('organisation_role_nominations', function (Blueprint $table): void {
            $table->string('id', 128)->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('role_id', 96);
            $table->string('status', 16);
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['customer_account_id', 'company_id', 'role_id', 'status'], 'organisation_role_nomination_lookup');
        });

        Schema::create('scoped_access_grant_histories', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('scoped_access_grant_id')->constrained('scoped_access_grants')->restrictOnDelete();
            $table->string('change', 16);
            $table->unsignedInteger('source_version_before');
            $table->unsignedInteger('source_version_after');
            $table->string('delegation_authority_id', 128)->nullable();
            $table->unsignedInteger('delegation_authority_version')->nullable();
            $table->json('previous_snapshot')->nullable();
            $table->json('next_snapshot')->nullable();
            $table->timestampTz('effective_at');
            $table->timestampTz('created_at');
            $table->unique(['scoped_access_grant_id', 'source_version_after'], 'scoped_grant_history_version_unique');
            $table->index(['scoped_access_grant_id', 'effective_at'], 'scoped_grant_history_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('scoped_access_grant_histories');
        Schema::dropIfExists('organisation_role_nominations');
        Schema::dropIfExists('external_staff_nominations');
        Schema::dropIfExists('owner_grant_delegations');
        Schema::dropIfExists('owner_administrator_appointments');
    }
};
