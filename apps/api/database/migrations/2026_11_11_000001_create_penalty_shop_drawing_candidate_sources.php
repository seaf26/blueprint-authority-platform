<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLE = 'penalty_shop_drawing_candidate_sources';

    public function up(): void
    {
        Schema::create(self::TABLE, function (Blueprint $table): void {
            $table->uuid('source_event_id')->primary();
            $table->uuid('project_id')->index('penalty_drawing_candidate_project_idx');
            $table->uuid('company_id')->index('penalty_drawing_candidate_company_idx');
            $table->uuid('contract_id')->index('penalty_drawing_candidate_contract_idx');
            $table->uuid('review_record_id');
            $table->unsignedInteger('review_business_version');
            $table->uuid('drawing_record_id');
            $table->unsignedInteger('drawing_business_version');
            $table->uuid('series_id');
            $table->unsignedInteger('series_revision');
            $table->unsignedInteger('contract_business_version');
            $table->unsignedInteger('rejection_number');
            $table->string('decision', 32);
            $table->text('reason');
            $table->timestampTz('decided_at');
            $table->timestampTz('source_recorded_at');
            $table->char('source_payload_sha256', 64);
            $table->timestampTz('created_at');
            $table->unique(['review_record_id', 'review_business_version'], 'penalty_drawing_candidate_review_uq');
        });

        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Penalty shop-drawing source history requires MySQL or SQLite.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared('CREATE TRIGGER penalty_drawing_candidate_immutable_update BEFORE UPDATE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty shop-drawing source history is append-only'); END");
            DB::unprepared('CREATE TRIGGER penalty_drawing_candidate_immutable_delete BEFORE DELETE ON '.self::TABLE." BEGIN SELECT RAISE(ABORT, 'Penalty shop-drawing source history is append-only'); END");

            return;
        }

        DB::unprepared('CREATE TRIGGER penalty_drawing_candidate_immutable_update BEFORE UPDATE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty shop-drawing source history is append-only'");
        DB::unprepared('CREATE TRIGGER penalty_drawing_candidate_immutable_delete BEFORE DELETE ON '.self::TABLE." FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Penalty shop-drawing source history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_drawing_candidate_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS penalty_drawing_candidate_immutable_delete');
        Schema::dropIfExists(self::TABLE);
    }
};
