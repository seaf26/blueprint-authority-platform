<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_inspection_reassignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->constrained('site_inspection_requests')->restrictOnDelete();
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('from_customer_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('to_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('execution_appointment_id')->constrained('execution_appointments')->restrictOnDelete();
            $table->unsignedInteger('source_record_version');
            $table->unsignedInteger('result_business_version');
            $table->unsignedInteger('result_record_version');
            $table->json('result');
            $table->timestampTz('occurred_at');
            $table->index(['inspection_request_id', 'occurred_at'], 'site_ir_reassign_history_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER site_ir_reassignments_immutable_update BEFORE UPDATE ON site_inspection_reassignments BEGIN SELECT RAISE(ABORT, 'Site inspection reassignment history is append-only'); END");
            DB::unprepared("CREATE TRIGGER site_ir_reassignments_immutable_delete BEFORE DELETE ON site_inspection_reassignments BEGIN SELECT RAISE(ABORT, 'Site inspection reassignment history is append-only'); END");
        } else {
            DB::unprepared("CREATE TRIGGER site_ir_reassignments_immutable_update BEFORE UPDATE ON site_inspection_reassignments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection reassignment history is append-only'");
            DB::unprepared("CREATE TRIGGER site_ir_reassignments_immutable_delete BEFORE DELETE ON site_inspection_reassignments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection reassignment history is append-only'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_reassignments_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_reassignments_immutable_delete');
        Schema::dropIfExists('site_inspection_reassignments');
    }
};
