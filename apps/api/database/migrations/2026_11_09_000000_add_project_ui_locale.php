<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table): void {
            $table->string('ui_locale', 2)->nullable()->after('currency');
        });

        Schema::create('project_settings_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->foreign('project_id', 'project_settings_audit_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'project_settings_audit_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'project_settings_audit_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->string('action', 64);
            $table->unsignedInteger('settings_version_before');
            $table->unsignedInteger('settings_version_after');
            $table->string('locale_before', 2)->nullable();
            $table->string('locale_after', 2)->nullable();
            $table->timestampTz('occurred_at');
            $table->index(['project_id', 'occurred_at'], 'project_settings_audit_history_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_update BEFORE UPDATE ON project_settings_audits BEGIN SELECT RAISE(ABORT, 'Project settings audit history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_delete BEFORE DELETE ON project_settings_audits BEGIN SELECT RAISE(ABORT, 'Project settings audit history is append-only'); END");
        } else {
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_update BEFORE UPDATE ON project_settings_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project settings audit history is append-only'");
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_delete BEFORE DELETE ON project_settings_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project settings audit history is append-only'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS project_settings_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_settings_audits_immutable_delete');
        Schema::dropIfExists('project_settings_audits');
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropColumn('ui_locale');
        });
    }
};
