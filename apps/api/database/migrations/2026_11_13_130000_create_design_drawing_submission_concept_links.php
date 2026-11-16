<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_drawing_submission_concept_links', function (Blueprint $table): void {
            $table->foreignUuid('drawing_submission_id')->primary()->constrained('design_drawing_submissions', 'id', 'ddsc_submission_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'ddsc_project_fk')->restrictOnDelete();
            $table->foreignUuid('concept_submission_id')->constrained('design_concept_submissions', 'id', 'ddsc_concept_submission_fk')->restrictOnDelete();
            $table->foreignUuid('concept_decision_id')->constrained('design_concept_decisions', 'id', 'ddsc_concept_decision_fk')->restrictOnDelete();
            $table->uuid('concept_file_version_id');
            $table->unsignedInteger('concept_business_version');
            $table->timestampTz('linked_at');

            $table->index(['project_id', 'concept_submission_id'], 'design_drawing_submission_concept_history_lookup');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_drawing_submission_concept_links_immutable_update BEFORE UPDATE ON design_drawing_submission_concept_links BEGIN SELECT RAISE(ABORT, 'Design drawing concept links are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_drawing_submission_concept_links_immutable_delete BEFORE DELETE ON design_drawing_submission_concept_links BEGIN SELECT RAISE(ABORT, 'Design drawing concept links are immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER design_drawing_submission_concept_links_immutable_update BEFORE UPDATE ON design_drawing_submission_concept_links FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design drawing concept links are immutable'");
            DB::unprepared("CREATE TRIGGER design_drawing_submission_concept_links_immutable_delete BEFORE DELETE ON design_drawing_submission_concept_links FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design drawing concept links are immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_submission_concept_links_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_submission_concept_links_immutable_delete');
        Schema::dropIfExists('design_drawing_submission_concept_links');
    }
};
