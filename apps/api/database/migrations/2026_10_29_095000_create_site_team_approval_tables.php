<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_team_change_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('member_id');
            $table->unsignedInteger('team_version');
            $table->string('name', 240);
            $table->string('role', 120);
            $table->foreignUuid('cv_file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->unsignedInteger('cv_version');
            $table->enum('change_type', ['addition', 'replacement']);
            $table->uuid('replaces_member_id')->nullable();
            $table->string('reason', 4000);
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'site_team_change_submitter_fk')->restrictOnDelete();
            $table->string('state', 16)->default('pending');
            $table->unsignedInteger('record_version')->default(1);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->unique(['contract_id', 'member_id', 'team_version'], 'site_team_change_version_unique');
            $table->index(['contract_id', 'state', 'created_at'], 'site_team_change_contract_state_idx');
        });

        Schema::create('site_team_member_cv_versions', function (Blueprint $table): void {
            $table->foreignUuid('file_version_id')->primary()->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'site_team_cv_contract_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'site_team_cv_project_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'site_team_cv_company_fk')->restrictOnDelete();
            $table->uuid('member_id');
            $table->unsignedInteger('team_version');
            $table->unsignedInteger('cv_version');
            $table->string('command_id', 128)->unique();
            $table->timestampTz('created_at');
            $table->unique(['contract_id', 'member_id', 'team_version'], 'site_team_cv_team_version_unique');
            $table->unique(['contract_id', 'member_id', 'cv_version'], 'site_team_cv_person_version_unique');
        });

        Schema::create('site_team_member_reviews', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('change_request_id')->constrained('site_team_change_requests')->restrictOnDelete();
            $table->unsignedInteger('team_version');
            $table->unsignedInteger('cv_version');
            $table->enum('decision', ['approved', 'rejected']);
            $table->string('reason', 4000);
            $table->foreignUuid('reviewer_customer_account_id')->constrained('customer_accounts', 'id', 'site_team_review_actor_fk')->restrictOnDelete();
            $table->string('role_reference', 128);
            $table->unsignedInteger('approval_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('reviewed_at');
            $table->unique(['change_request_id', 'approval_version'], 'site_team_review_version_unique');
        });

        Schema::create('site_team_member_commencements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->uuid('member_id');
            $table->unsignedInteger('team_version');
            $table->foreignUuid('approval_id')->constrained('site_team_member_reviews')->restrictOnDelete();
            $table->unsignedInteger('approval_version');
            $table->foreignUuid('recorded_by_customer_account_id')->constrained('customer_accounts', 'id', 'site_team_commence_actor_fk')->restrictOnDelete();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('commenced_at');
            $table->unique(['contract_id', 'member_id', 'team_version'], 'site_team_commencement_version_unique');
        });

        foreach (['site_team_member_cv_versions', 'site_team_member_reviews', 'site_team_member_commencements'] as $table) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Site team decisions are immutable'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Site team decisions are immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site team decisions are immutable'");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site team decisions are immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['site_team_member_cv_versions', 'site_team_member_reviews', 'site_team_member_commencements'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('site_team_member_commencements');
        Schema::dropIfExists('site_team_member_reviews');
        Schema::dropIfExists('site_team_member_cv_versions');
        Schema::dropIfExists('site_team_change_requests');
    }
};
