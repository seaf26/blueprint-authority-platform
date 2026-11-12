<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_drawing_revisions_supersession_immutable_update BEFORE UPDATE ON design_drawing_revisions WHEN OLD.supersedes_revision_id IS NOT NEW.supersedes_revision_id BEGIN SELECT RAISE(ABORT, 'Design revision supersession links are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_drawing_revisions_supersession_immutable_delete BEFORE DELETE ON design_drawing_revisions WHEN OLD.supersedes_revision_id IS NOT NULL BEGIN SELECT RAISE(ABORT, 'Design revision supersession links are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER design_drawing_revisions_supersession_immutable_update BEFORE UPDATE ON design_drawing_revisions FOR EACH ROW BEGIN IF NOT (NEW.supersedes_revision_id <=> OLD.supersedes_revision_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design revision supersession links are immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER design_drawing_revisions_supersession_immutable_delete BEFORE DELETE ON design_drawing_revisions FOR EACH ROW BEGIN IF OLD.supersedes_revision_id IS NOT NULL THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design revision supersession links are immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_revisions_supersession_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_revisions_supersession_immutable_delete');
    }
};
