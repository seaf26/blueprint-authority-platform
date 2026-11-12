<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contracts', function (Blueprint $table): void {
            // M-01 may leave these unset until exact accepted-LOA terms are available.
            $table->date('completion_date')->nullable();
            $table->json('completion_date_source_ref')->nullable();
            $table->json('approved_programme_ref')->nullable();
        });

        Schema::create('contract_programme_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('programme_id');
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cpr_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'cpr_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('awarded_company_id');
            $table->foreign('awarded_company_id', 'cpr_awarded_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->string('status');
            $table->uuid('source_file_version_id')->nullable();
            $table->foreign('source_file_version_id', 'cpr_source_file_version_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->json('activities');
            $table->date('planned_completion_date');
            $table->uuid('created_by_customer_account_id');
            $table->foreign('created_by_customer_account_id', 'cpr_created_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('submitted_at')->nullable();
            $table->timestamps();

            $table->unique(['contract_id', 'programme_id', 'business_version'], 'contract_programme_business_version_unique');
            $table->index(['contract_id', 'contract_business_version', 'status'], 'contract_programme_contract_status_idx');
            $table->index(['project_id', 'awarded_company_id', 'contract_id'], 'contract_programme_scope_idx');
        });

        Schema::create('contract_programme_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->uuid('contract_id')->index();
            $table->uuid('programme_id')->index();
            $table->unsignedInteger('business_version')->nullable();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'cpc_actor_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('action', 80);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('contract_programme_reviews', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('programme_id')->index();
            $table->uuid('programme_revision_id');
            $table->foreign('programme_revision_id', 'cprev_programme_revision_fk')->references('id')->on('contract_programme_revisions')->restrictOnDelete();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cprev_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id')->index();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'cprev_actor_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 80);
            $table->string('decision', 32);
            $table->text('reason')->nullable();
            $table->boolean('resident_engineer_override')->default(false);
            $table->date('contract_completion_date')->nullable();
            $table->date('planned_completion_date');
            $table->unsignedInteger('programme_business_version');
            $table->timestampTz('recorded_at');
            $table->uuid('event_id')->unique();
        });

        Schema::create('contract_programme_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique();
            $table->uuid('contract_id')->index();
            $table->uuid('project_id')->index();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'cpa_actor_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('programme_id')->nullable()->index();
            $table->unsignedInteger('business_version')->nullable();
            $table->string('action', 100);
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
        });

        Schema::create('contract_weekly_progress_reports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->foreign('contract_id', 'cwpr_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'cwpr_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('awarded_company_id');
            $table->foreign('awarded_company_id', 'cwpr_awarded_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->uuid('baseline_programme_id');
            $table->unsignedInteger('baseline_business_version');
            $table->date('week_ending');
            $table->json('actuals');
            $table->uuid('correction_of_report_id')->nullable();
            $table->foreign('correction_of_report_id', 'cwpr_correction_report_fk')->references('id')->on('contract_weekly_progress_reports')->restrictOnDelete();
            $table->text('correction_reason')->nullable();
            $table->uuid('submitted_by_customer_account_id');
            $table->foreign('submitted_by_customer_account_id', 'cwpr_submitted_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->uuid('event_id')->unique();
            $table->index(['contract_id', 'week_ending', 'recorded_at'], 'contract_progress_week_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_weekly_progress_reports');
        Schema::dropIfExists('contract_programme_audits');
        Schema::dropIfExists('contract_programme_reviews');
        Schema::dropIfExists('contract_programme_commands');
        Schema::dropIfExists('contract_programme_revisions');
        Schema::table('contracts', function (Blueprint $table): void {
            $table->dropColumn(['completion_date', 'completion_date_source_ref', 'approved_programme_ref']);
        });
    }
};
