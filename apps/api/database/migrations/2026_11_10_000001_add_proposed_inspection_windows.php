<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->date('inspection_window_start_date')->nullable();
            $table->date('inspection_window_end_date')->nullable();
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER site_ir_window_pair_insert BEFORE INSERT ON site_inspection_requests WHEN (NEW.inspection_window_start_date IS NULL) != (NEW.inspection_window_end_date IS NULL) OR (NEW.inspection_window_start_date IS NOT NULL AND NEW.inspection_window_end_date < NEW.inspection_window_start_date) BEGIN SELECT RAISE(ABORT, 'Invalid proposed inspection window'); END");
            DB::unprepared("CREATE TRIGGER site_ir_window_pair_update BEFORE UPDATE ON site_inspection_requests WHEN (NEW.inspection_window_start_date IS NULL) != (NEW.inspection_window_end_date IS NULL) OR (NEW.inspection_window_start_date IS NOT NULL AND NEW.inspection_window_end_date < NEW.inspection_window_start_date) BEGIN SELECT RAISE(ABORT, 'Invalid proposed inspection window'); END");
            DB::unprepared("CREATE TRIGGER site_inspection_window_source_immutable_update BEFORE UPDATE ON site_inspection_requests WHEN NEW.inspection_window_start_date IS NOT OLD.inspection_window_start_date OR NEW.inspection_window_end_date IS NOT OLD.inspection_window_end_date BEGIN SELECT RAISE(ABORT, 'Site inspection window source facts are immutable'); END");
        } else {
            DB::statement('ALTER TABLE site_inspection_requests ADD CONSTRAINT site_ir_window_pair CHECK ((inspection_window_start_date IS NULL AND inspection_window_end_date IS NULL) OR (inspection_window_start_date IS NOT NULL AND inspection_window_end_date IS NOT NULL AND inspection_window_end_date >= inspection_window_start_date))');
            DB::unprepared("CREATE TRIGGER site_inspection_window_source_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.inspection_window_start_date <=> OLD.inspection_window_start_date) OR NOT (NEW.inspection_window_end_date <=> OLD.inspection_window_end_date) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection window source facts are immutable'; END IF; END");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_window_source_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_window_pair_insert');
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_window_pair_update');
        if (DB::connection()->getDriverName() !== 'sqlite') {
            DB::statement('ALTER TABLE site_inspection_requests DROP CHECK site_ir_window_pair');
        }

        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->dropColumn(['inspection_window_start_date', 'inspection_window_end_date']);
        });
    }
};
