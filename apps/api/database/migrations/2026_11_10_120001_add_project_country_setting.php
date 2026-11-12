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
            $table->char('country', 2)->nullable()->after('ui_locale');
        });

        Schema::table('project_settings_audits', function (Blueprint $table): void {
            $table->char('country_before', 2)->nullable();
            $table->char('country_after', 2)->nullable();
        });
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS project_settings_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_settings_audits_immutable_delete');

        Schema::table('project_settings_audits', function (Blueprint $table): void {
            $table->dropColumn(['country_before', 'country_after']);
        });
        Schema::table('projects', function (Blueprint $table): void {
            $table->dropColumn('country');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_update BEFORE UPDATE ON project_settings_audits BEGIN SELECT RAISE(ABORT, 'Project settings audit history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_delete BEFORE DELETE ON project_settings_audits BEGIN SELECT RAISE(ABORT, 'Project settings audit history is append-only'); END");
        } else {
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_update BEFORE UPDATE ON project_settings_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project settings audit history is append-only'");
            DB::unprepared("CREATE TRIGGER project_settings_audits_immutable_delete BEFORE DELETE ON project_settings_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project settings audit history is append-only'");
        }
    }
};
