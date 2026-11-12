<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_milestone_date_variance_sources';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('source_event_id')->primary();
            $table->uuid('project_id')->index();
            $table->uuid('company_id')->index();
            $table->uuid('contract_id')->index();
            $table->uuid('programme_record_id');
            $table->unsignedInteger('programme_business_version');
            $table->uuid('report_record_id');
            $table->unsignedInteger('report_business_version');
            $table->string('activity_id', 120);
            $table->string('milestone_ref', 200);
            $table->date('planned_end');
            $table->date('reported_actual_end');
            $table->date('week_ending');
            $table->uuid('correction_of_report_id')->nullable();
            $table->timestampTz('recorded_at');
            $table->char('source_payload_sha256', 64);
            $table->timestampTz('created_at');
            $table->unique(['report_record_id', 'activity_id'], 'penalty_milestone_report_activity_uq');
            $table->index(['contract_id', 'recorded_at'], 'penalty_milestone_contract_recorded_idx');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_milestone_variance_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty milestone variance source history is append-only'); END");
            DB::unprepared('CREATE TRIGGER penalty_milestone_variance_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty milestone variance source history is append-only'); END");

            return;
        }
        if ($driver !== 'mysql') {
            throw new RuntimeException('Penalty milestone variance source history requires MySQL or SQLite.');
        }

        DB::unprepared('CREATE TRIGGER penalty_milestone_variance_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty milestone variance source history is append-only'");
        DB::unprepared('CREATE TRIGGER penalty_milestone_variance_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty milestone variance source history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_milestone_variance_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_milestone_variance_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
