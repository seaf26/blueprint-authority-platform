<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_ir_coordination_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id')->index();
            $table->string('decision_type', 32);
            $table->text('reason');
            $table->json('inspection_refs');
            $table->json('contractor_instructions');
            $table->uuid('coordinator_customer_account_id');
            $table->uuid('coordinator_company_id');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->unsignedInteger('business_version')->default(1);
            $table->timestamp('recorded_at');
            $table->timestamp('created_at');
            $table->index(['project_id', 'recorded_at', 'id'], 'site_ir_coordination_project_time_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER site_ir_coordination_validate_insert BEFORE INSERT ON site_ir_coordination_decisions WHEN NEW.decision_type NOT IN ('sequence', 'joint-inspection', 'release-condition') OR NEW.business_version != 1 BEGIN SELECT RAISE(ABORT, 'Invalid Site IR coordination decision'); END");
            DB::unprepared("CREATE TRIGGER site_ir_coordination_immutable_update BEFORE UPDATE ON site_ir_coordination_decisions BEGIN SELECT RAISE(ABORT, 'Site IR coordination decisions are immutable'); END");
            DB::unprepared("CREATE TRIGGER site_ir_coordination_immutable_delete BEFORE DELETE ON site_ir_coordination_decisions BEGIN SELECT RAISE(ABORT, 'Site IR coordination decisions are immutable'); END");
        } else {
            DB::statement("ALTER TABLE site_ir_coordination_decisions ADD CONSTRAINT site_ir_coordination_type_valid CHECK (decision_type IN ('sequence', 'joint-inspection', 'release-condition'))");
            DB::statement('ALTER TABLE site_ir_coordination_decisions ADD CONSTRAINT site_ir_coordination_version_one CHECK (business_version = 1)');
            DB::unprepared("CREATE TRIGGER site_ir_coordination_immutable_update BEFORE UPDATE ON site_ir_coordination_decisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site IR coordination decisions are immutable'");
            DB::unprepared("CREATE TRIGGER site_ir_coordination_immutable_delete BEFORE DELETE ON site_ir_coordination_decisions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site IR coordination decisions are immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_coordination_immutable_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_coordination_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_ir_coordination_validate_insert');
        Schema::dropIfExists('site_ir_coordination_decisions');
    }
};
