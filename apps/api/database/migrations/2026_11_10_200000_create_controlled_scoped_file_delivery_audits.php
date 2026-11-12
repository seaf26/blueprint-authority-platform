<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('controlled_scoped_file_delivery_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id');
            $table->string('event_type', 24);
            $table->foreignUuid('file_version_id')->constrained('controlled_file_versions', 'file_version_id')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->nullable()->constrained('contracts')->restrictOnDelete();
            $table->string('owning_record_type', 64);
            $table->uuid('owning_record_id');
            $table->unsignedInteger('business_version');
            $table->unsignedBigInteger('actor_user_id');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'controlled_delivery_actor_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedBigInteger('bytes_sent')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['delivery_id', 'event_type'], 'controlled_scoped_delivery_event_once');
            $table->index(['file_version_id', 'occurred_at'], 'controlled_scoped_delivery_file_time');
        });

        if (DB::getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER controlled_scoped_file_delivery_audits_immutable_update BEFORE UPDATE ON controlled_scoped_file_delivery_audits BEGIN SELECT RAISE(ABORT, 'Scoped file delivery history is immutable'); END");
            DB::unprepared("CREATE TRIGGER controlled_scoped_file_delivery_audits_immutable_delete BEFORE DELETE ON controlled_scoped_file_delivery_audits BEGIN SELECT RAISE(ABORT, 'Scoped file delivery history is immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER controlled_scoped_file_delivery_audits_immutable_update BEFORE UPDATE ON controlled_scoped_file_delivery_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Scoped file delivery history is immutable'");
            DB::unprepared("CREATE TRIGGER controlled_scoped_file_delivery_audits_immutable_delete BEFORE DELETE ON controlled_scoped_file_delivery_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Scoped file delivery history is immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_scoped_file_delivery_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_scoped_file_delivery_audits_immutable_delete');
        Schema::dropIfExists('controlled_scoped_file_delivery_audits');
    }
};
