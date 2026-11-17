<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_ncr_deadline_candidate_sources';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('source_event_id')->primary();
            $table->uuid('project_id')->index('penalty_ncr_deadline_project_idx');
            $table->uuid('company_id')->index('penalty_ncr_deadline_company_idx');
            $table->uuid('contract_id')->index('penalty_ncr_deadline_contract_idx');
            $table->uuid('ncr_record_id');
            $table->unsignedInteger('ncr_business_version');
            $table->string('deadline_record_type', 32);
            $table->uuid('deadline_record_id');
            $table->unsignedInteger('deadline_business_version');
            $table->unsignedInteger('contract_business_version');
            $table->string('severity', 32);
            $table->timestampTz('original_deadline_at');
            $table->timestampTz('effective_deadline_at');
            $table->timestampTz('overdue_detected_at');
            $table->char('source_payload_sha256', 64);
            $table->timestampTz('created_at');
            $table->unique(['deadline_record_type', 'deadline_record_id', 'deadline_business_version'], 'penalty_ncr_deadline_source_uq');
        });

        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Penalty NCR deadline source history requires MySQL or SQLite.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_ncr_deadline_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty NCR deadline source history is append-only'); END");
            DB::unprepared('CREATE TRIGGER penalty_ncr_deadline_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty NCR deadline source history is append-only'); END");

            return;
        }

        DB::unprepared('CREATE TRIGGER penalty_ncr_deadline_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty NCR deadline source history is append-only'");
        DB::unprepared('CREATE TRIGGER penalty_ncr_deadline_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty NCR deadline source history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_ncr_deadline_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_ncr_deadline_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
