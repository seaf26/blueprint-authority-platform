<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Controlled replacement receipts require MySQL or SQLite.');
        }

        Schema::create('controlled_file_replacement_receipts', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->char('command_fingerprint', 64);
            $table->uuid('file_version_id')->unique();
            $table->timestampTz('created_at');
            $table->foreign('file_version_id')
                ->references('file_version_id')
                ->on('controlled_file_versions');
        });

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER controlled_file_replacement_receipts_immutable_update BEFORE UPDATE ON controlled_file_replacement_receipts BEGIN SELECT RAISE(ABORT, 'Controlled replacement receipts are immutable'); END");
            DB::unprepared("CREATE TRIGGER controlled_file_replacement_receipts_immutable_delete BEFORE DELETE ON controlled_file_replacement_receipts BEGIN SELECT RAISE(ABORT, 'Controlled replacement receipts are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER controlled_file_replacement_receipts_immutable_update BEFORE UPDATE ON controlled_file_replacement_receipts FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled replacement receipts are immutable'");
        DB::unprepared("CREATE TRIGGER controlled_file_replacement_receipts_immutable_delete BEFORE DELETE ON controlled_file_replacement_receipts FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Controlled replacement receipts are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_replacement_receipts_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_replacement_receipts_immutable_delete');
        Schema::dropIfExists('controlled_file_replacement_receipts');
    }
};
