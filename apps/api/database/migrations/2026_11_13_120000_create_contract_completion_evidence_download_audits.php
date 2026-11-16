<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_completion_evidence_download_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id');
            $table->string('event_type', 24);
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->unsignedBigInteger('actor_user_id');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'cced_actor_account_fk')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedBigInteger('bytes_sent')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['delivery_id', 'event_type'], 'cced_delivery_event_once');
            $table->index(['contract_id', 'occurred_at'], 'cced_contract_time_idx');
            $table->index(['file_version_id', 'occurred_at'], 'cced_file_time_idx');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER contract_completion_evidence_download_audits_immutable_update BEFORE UPDATE ON contract_completion_evidence_download_audits BEGIN SELECT RAISE(ABORT, 'Contract completion evidence download history is append-only'); END");
            DB::unprepared("CREATE TRIGGER contract_completion_evidence_download_audits_immutable_delete BEFORE DELETE ON contract_completion_evidence_download_audits BEGIN SELECT RAISE(ABORT, 'Contract completion evidence download history is append-only'); END");
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            DB::unprepared("CREATE TRIGGER contract_completion_evidence_download_audits_immutable_update BEFORE UPDATE ON contract_completion_evidence_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract completion evidence download history is append-only'");
            DB::unprepared("CREATE TRIGGER contract_completion_evidence_download_audits_immutable_delete BEFORE DELETE ON contract_completion_evidence_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract completion evidence download history is append-only'");
        } elseif ($driver === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION cced_reject_history_change() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'Contract completion evidence download history is append-only'; RETURN OLD; END; \$\$");
            DB::unprepared('CREATE TRIGGER contract_completion_evidence_download_audits_immutable_update BEFORE UPDATE OR DELETE ON contract_completion_evidence_download_audits FOR EACH ROW EXECUTE FUNCTION cced_reject_history_change()');
        } else {
            throw new RuntimeException('Contract completion evidence download audit immutability requires MySQL, MariaDB, PostgreSQL, or SQLite.');
        }
    }

    public function down(): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::unprepared('DROP TRIGGER IF EXISTS contract_completion_evidence_download_audits_immutable_update ON contract_completion_evidence_download_audits');
            DB::unprepared('DROP TRIGGER IF EXISTS contract_completion_evidence_download_audits_immutable_delete ON contract_completion_evidence_download_audits');
            DB::unprepared('DROP FUNCTION IF EXISTS cced_reject_history_change()');
        } else {
            DB::unprepared('DROP TRIGGER IF EXISTS contract_completion_evidence_download_audits_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS contract_completion_evidence_download_audits_immutable_delete');
        }
        Schema::dropIfExists('contract_completion_evidence_download_audits');
    }
};
