<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_drawing_submissions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('design_drawings')->restrictOnDelete();
            $table->foreignUuid('revision_id')->unique()->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('expected_concurrency_version');
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'dds_submitted_by_fk')->restrictOnDelete();
            $table->uuid('company_id');
            $table->string('role_reference', 96);
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->uuid('result_id')->unique();
            $table->uuid('event_id')->unique();
            $table->timestampTz('submitted_at');
            $table->index(['project_id', 'drawing_id', 'submitted_at'], 'design_drawing_submission_lookup');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_drawing_submissions_immutable_update BEFORE UPDATE ON design_drawing_submissions BEGIN SELECT RAISE(ABORT, 'Design drawing submissions are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_drawing_submissions_immutable_delete BEFORE DELETE ON design_drawing_submissions BEGIN SELECT RAISE(ABORT, 'Design drawing submissions are immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER design_drawing_submissions_immutable_update BEFORE UPDATE ON design_drawing_submissions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design drawing submissions are immutable'");
            DB::unprepared("CREATE TRIGGER design_drawing_submissions_immutable_delete BEFORE DELETE ON design_drawing_submissions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design drawing submissions are immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_submissions_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_submissions_immutable_delete');
        Schema::dropIfExists('design_drawing_submissions');
    }
};
