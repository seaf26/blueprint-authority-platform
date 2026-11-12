<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Issued Design transmittal immutability requires MySQL, MariaDB, or SQLite.');
        }

        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_delete');

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals WHEN OLD.status = 'sent' OR (NEW.status = 'sent' AND (OLD.id IS NOT NEW.id OR OLD.project_id IS NOT NEW.project_id OR OLD.consultant_company_id IS NOT NEW.consultant_company_id OR OLD.recipient_company_id IS NOT NEW.recipient_company_id OR OLD.created_by_customer_account_id IS NOT NEW.created_by_customer_account_id OR OLD.included_revision_snapshot IS NOT NEW.included_revision_snapshot OR OLD.cover_letter_file_version_id IS NOT NEW.cover_letter_file_version_id OR OLD.cover_letter_evidence_ref IS NOT NEW.cover_letter_evidence_ref OR OLD.create_command_id IS NOT NEW.create_command_id OR OLD.create_command_fingerprint IS NOT NEW.create_command_fingerprint OR OLD.create_command_result IS NOT NEW.create_command_result OR OLD.created_at IS NOT NEW.created_at)) BEGIN SELECT RAISE(ABORT, 'Issued Design transmittal snapshot is immutable'); END");
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals WHEN OLD.status = 'sent' BEGIN SELECT RAISE(ABORT, 'Issued Design transmittals are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' OR (NEW.status = 'sent' AND (NOT (NEW.id <=> OLD.id) OR NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.consultant_company_id <=> OLD.consultant_company_id) OR NOT (NEW.recipient_company_id <=> OLD.recipient_company_id) OR NOT (NEW.created_by_customer_account_id <=> OLD.created_by_customer_account_id) OR NOT (NEW.included_revision_snapshot <=> OLD.included_revision_snapshot) OR NOT (NEW.cover_letter_file_version_id <=> OLD.cover_letter_file_version_id) OR NOT (NEW.cover_letter_evidence_ref <=> OLD.cover_letter_evidence_ref) OR NOT (NEW.create_command_id <=> OLD.create_command_id) OR NOT (NEW.create_command_fingerprint <=> OLD.create_command_fingerprint) OR NOT (NEW.create_command_result <=> OLD.create_command_result) OR NOT (NEW.created_at <=> OLD.created_at))) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittal snapshot is immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittals are immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_delete');

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals WHEN OLD.status = 'sent' BEGIN SELECT RAISE(ABORT, 'Issued Design transmittals are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals WHEN OLD.status = 'sent' BEGIN SELECT RAISE(ABORT, 'Issued Design transmittals are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittals are immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittals are immutable'; END IF; END");
    }
};
