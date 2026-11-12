<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_rule_version_provenance_sources';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id')->index('penalty_rule_source_project_idx');
            $table->uuid('tender_package_id')->index('penalty_rule_source_package_idx');
            $table->unsignedInteger('package_business_version');
            $table->string('rules_record_type', 64);
            $table->uuid('rules_record_id');
            $table->unsignedInteger('rules_business_version');
            $table->uuid('issued_file_version_id');
            $table->uuid('issued_file_id');
            $table->string('issued_object_version_id', 255);
            $table->char('issued_checksum_sha256', 64);
            $table->string('owning_record_type', 64);
            $table->uuid('owning_record_id');
            $table->unsignedInteger('owning_business_version');
            $table->timestampTz('created_at');
        });

        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Penalty rules provenance source immutability requires MySQL or SQLite.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_rule_source_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty rules provenance source is immutable'); END");
            DB::unprepared('CREATE TRIGGER penalty_rule_source_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty rules provenance source is immutable'); END");

            return;
        }

        DB::unprepared('CREATE TRIGGER penalty_rule_source_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty rules provenance source is immutable'");
        DB::unprepared('CREATE TRIGGER penalty_rule_source_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty rules provenance source is immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_rule_source_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_rule_source_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
