<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_candidate_source_events';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('source_event_id')->primary();
            $table->uuid('project_id')->index('penalty_candidate_project_idx');
            $table->uuid('contract_id')->index('penalty_candidate_contract_idx');
            $table->string('source_record_type', 64);
            $table->uuid('source_record_id');
            $table->unsignedInteger('source_business_version');
            $table->uuid('inspection_record_id');
            $table->unsignedInteger('inspection_business_version');
            $table->timestampTz('submitted_at');
            $table->timestampTz('original_due_at');
            $table->timestampTz('adjusted_due_at');
            $table->timestampTz('escalation_due_at');
            $table->timestampTz('source_occurred_at');
            $table->timestampTz('source_recorded_at');
            $table->char('source_payload_sha256', 64);
            $table->timestampTz('created_at');
            $table->unique(['source_record_type', 'source_record_id', 'source_business_version'], 'penalty_candidate_source_ref_uq');
        });

        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Penalty candidate source history requires MySQL or SQLite.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_candidate_source_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty candidate source history is append-only'); END");
            DB::unprepared('CREATE TRIGGER penalty_candidate_source_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty candidate source history is append-only'); END");

            return;
        }

        DB::unprepared('CREATE TRIGGER penalty_candidate_source_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty candidate source history is append-only'");
        DB::unprepared('CREATE TRIGGER penalty_candidate_source_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty candidate source history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_candidate_source_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_candidate_source_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
