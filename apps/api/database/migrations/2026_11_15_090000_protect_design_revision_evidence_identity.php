<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use RuntimeException;

return new class extends Migration
{
    public function up(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            $triggers = [
                'design_drawing_revisions_identity_immutable_update' => "CREATE TRIGGER design_drawing_revisions_identity_immutable_update BEFORE UPDATE ON design_drawing_revisions WHEN NEW.id IS NOT OLD.id OR NEW.project_id IS NOT OLD.project_id OR NEW.drawing_id IS NOT OLD.drawing_id OR NEW.discipline IS NOT OLD.discipline OR NEW.revision_code IS NOT OLD.revision_code OR NEW.revision_code_normalized IS NOT OLD.revision_code_normalized OR NEW.file_version_id IS NOT OLD.file_version_id OR NEW.evidence_ref IS NOT OLD.evidence_ref OR NEW.recorded_by_customer_account_id IS NOT OLD.recorded_by_customer_account_id OR NEW.uploader_company_id IS NOT OLD.uploader_company_id OR NEW.evidence_uploader_actor_id IS NOT OLD.evidence_uploader_actor_id OR NEW.evidence_uploaded_at IS NOT OLD.evidence_uploaded_at OR NEW.command_id IS NOT OLD.command_id OR NEW.command_fingerprint IS NOT OLD.command_fingerprint OR NEW.recorded_at IS NOT OLD.recorded_at OR NEW.created_at IS NOT OLD.created_at BEGIN SELECT RAISE(ABORT, 'Design revision evidence identity is immutable'); END",
                'design_drawing_revisions_immutable_delete' => "CREATE TRIGGER design_drawing_revisions_immutable_delete BEFORE DELETE ON design_drawing_revisions BEGIN SELECT RAISE(ABORT, 'Design drawing revisions are immutable'); END",
            ];
        } elseif (DB::connection()->getDriverName() === 'mysql') {
            $triggers = [
                'design_drawing_revisions_identity_immutable_update' => "CREATE TRIGGER design_drawing_revisions_identity_immutable_update BEFORE UPDATE ON design_drawing_revisions FOR EACH ROW BEGIN IF NOT (NEW.id <=> OLD.id AND NEW.project_id <=> OLD.project_id AND NEW.drawing_id <=> OLD.drawing_id AND NEW.discipline <=> OLD.discipline AND NEW.revision_code <=> OLD.revision_code AND NEW.revision_code_normalized <=> OLD.revision_code_normalized AND NEW.file_version_id <=> OLD.file_version_id AND CAST(NEW.evidence_ref AS CHAR) <=> CAST(OLD.evidence_ref AS CHAR) AND NEW.recorded_by_customer_account_id <=> OLD.recorded_by_customer_account_id AND NEW.uploader_company_id <=> OLD.uploader_company_id AND NEW.evidence_uploader_actor_id <=> OLD.evidence_uploader_actor_id AND NEW.evidence_uploaded_at <=> OLD.evidence_uploaded_at AND NEW.command_id <=> OLD.command_id AND NEW.command_fingerprint <=> OLD.command_fingerprint AND NEW.recorded_at <=> OLD.recorded_at AND NEW.created_at <=> OLD.created_at) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design revision evidence identity is immutable'; END IF; END",
                'design_drawing_revisions_immutable_delete' => "CREATE TRIGGER design_drawing_revisions_immutable_delete BEFORE DELETE ON design_drawing_revisions FOR EACH ROW BEGIN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design drawing revisions are immutable'; END",
            ];
        } else {
            throw new RuntimeException('Design revision evidence protection requires SQLite or MySQL.');
        }

        foreach ($triggers as $name => $sql) {
            if (! $this->triggerExists($name)) {
                DB::unprepared($sql);
            }
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_revisions_identity_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_drawing_revisions_immutable_delete');
    }

    private function triggerExists(string $name): bool
    {
        $exists = match (DB::connection()->getDriverName()) {
            'sqlite' => DB::selectOne(
                'SELECT 1 FROM sqlite_master WHERE type = ? AND name = ? AND tbl_name = ? LIMIT 1',
                ['trigger', $name, 'design_drawing_revisions'],
            ),
            'mysql' => DB::selectOne(
                'SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = ? AND EVENT_OBJECT_TABLE = ? LIMIT 1',
                [$name, 'design_drawing_revisions'],
            ),
            default => throw new RuntimeException('Design revision evidence protection requires SQLite or MySQL.'),
        };

        return $exists !== null;
    }
};
