<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_ncr_deadline_pending_events';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('ncr_record_id');
            $table->unsignedInteger('ncr_business_version');
            $table->uuid('deadline_record_id');
            $table->unsignedInteger('deadline_business_version');
            $table->uuid('contract_record_id');
            $table->unsignedInteger('contract_business_version');
            $table->uuid('rule_record_id');
            $table->unsignedInteger('rule_business_version');
            $table->uuid('project_id')->index('penalty_ncr_pending_project_idx');
            $table->uuid('contract_id')->index('penalty_ncr_pending_contract_idx');
            $table->timestampTz('original_deadline_at');
            $table->timestampTz('effective_deadline_at');
            $table->timestampTz('detected_at');
            $table->json('response_history_json');
            $table->string('cap_value', 128);
            $table->char('cap_currency', 3);
            $table->string('status', 16)->default('Pending');
            $table->char('source_payload_sha256', 64);
            $table->timestampTz('created_at');
            $table->unique([
                'ncr_record_id', 'deadline_record_id', 'deadline_business_version',
                'contract_record_id', 'contract_business_version', 'rule_record_id', 'rule_business_version',
            ], 'penalty_ncr_pending_event_key_uq');
        });

        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Penalty NCR Pending event history requires MySQL or SQLite.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_ncr_pending_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty NCR Pending event history is append-only'); END");
            DB::unprepared('CREATE TRIGGER penalty_ncr_pending_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty NCR Pending event history is append-only'); END");

            return;
        }

        DB::unprepared('CREATE TRIGGER penalty_ncr_pending_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty NCR Pending event history is append-only'");
        DB::unprepared('CREATE TRIGGER penalty_ncr_pending_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty NCR Pending event history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_ncr_pending_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_ncr_pending_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
