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

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals WHEN OLD.status = 'sent' BEGIN SELECT RAISE(ABORT, 'Issued Design transmittals are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals WHEN OLD.status = 'sent' BEGIN SELECT RAISE(ABORT, 'Issued Design transmittals are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_update BEFORE UPDATE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittals are immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER design_transmittals_issued_immutable_delete BEFORE DELETE ON design_transmittals FOR EACH ROW BEGIN IF OLD.status = 'sent' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Design transmittals are immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_transmittals_issued_immutable_delete');
    }
};
