<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_project_field_criteria_versions', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('work_field_id')->constrained('tender_work_fields')->restrictOnDelete();
            $table->uuid('criteria_id');
            $table->unsignedInteger('criteria_version');
            $table->timestampTz('created_at');
            $table->primary(['project_id', 'work_field_id', 'criteria_id', 'criteria_version'], 'tender_project_field_criteria_version_pk');
            $table->unique(['criteria_id', 'criteria_version'], 'tender_project_field_criteria_version_identity_unique');
            $table->foreign(['criteria_id', 'criteria_version'], 'tender_project_field_criteria_version_standard_fk')
                ->references(['id', 'version'])->on('tender_qualification_criteria_standards')->restrictOnDelete();
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_project_field_criteria_version_immutable_update BEFORE UPDATE ON tender_project_field_criteria_versions BEGIN SELECT RAISE(ABORT, 'Tender criteria version origin is immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_project_field_criteria_version_immutable_delete BEFORE DELETE ON tender_project_field_criteria_versions BEGIN SELECT RAISE(ABORT, 'Tender criteria version origin is immutable'); END");
        } elseif ($driver === 'mysql') {
            DB::unprepared("CREATE TRIGGER tender_project_field_criteria_version_immutable_update BEFORE UPDATE ON tender_project_field_criteria_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender criteria version origin is immutable'");
            DB::unprepared("CREATE TRIGGER tender_project_field_criteria_version_immutable_delete BEFORE DELETE ON tender_project_field_criteria_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender criteria version origin is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['update', 'delete'] as $operation) {
            DB::unprepared('DROP TRIGGER IF EXISTS tender_project_field_criteria_version_immutable_'.$operation);
        }
        Schema::dropIfExists('tender_project_field_criteria_versions');
    }
};
