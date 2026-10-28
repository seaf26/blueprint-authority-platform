<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->unique()->constrained('tender_packages')->restrictOnDelete();
            $table->timestampTz('initial_deadline');
            $table->timestampTz('resubmission_deadline');
            $table->foreignUuid('configured_by_customer_account_id');
            $table->foreign('configured_by_customer_account_id', 'tender_prequal_config_actor_fk')
                ->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('created_at');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_prequalification_configurations_immutable_update BEFORE UPDATE ON tender_prequalification_configurations BEGIN SELECT RAISE(ABORT, 'Tender prequalification configuration is immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_prequalification_configurations_immutable_delete BEFORE DELETE ON tender_prequalification_configurations BEGIN SELECT RAISE(ABORT, 'Tender prequalification configuration is immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER tender_prequalification_configurations_immutable_update BEFORE UPDATE ON tender_prequalification_configurations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender prequalification configuration is immutable'");
        DB::unprepared("CREATE TRIGGER tender_prequalification_configurations_immutable_delete BEFORE DELETE ON tender_prequalification_configurations FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender prequalification configuration is immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_prequalification_configurations_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_prequalification_configurations_immutable_delete');
        Schema::dropIfExists('tender_prequalification_configurations');
    }
};
