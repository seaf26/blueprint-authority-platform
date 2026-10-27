<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Design freeze immutability requires MySQL or SQLite.');
        }

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER design_discipline_freezes_immutable_update BEFORE UPDATE ON design_discipline_freezes BEGIN SELECT RAISE(ABORT, 'Design discipline freezes are immutable'); END");
            DB::unprepared("CREATE TRIGGER design_discipline_freezes_immutable_delete BEFORE DELETE ON design_discipline_freezes BEGIN SELECT RAISE(ABORT, 'Design discipline freezes are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER design_discipline_freezes_immutable_update BEFORE UPDATE ON design_discipline_freezes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design discipline freezes are immutable'");
        DB::unprepared("CREATE TRIGGER design_discipline_freezes_immutable_delete BEFORE DELETE ON design_discipline_freezes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Design discipline freezes are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS design_discipline_freezes_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS design_discipline_freezes_immutable_delete');
    }
};
