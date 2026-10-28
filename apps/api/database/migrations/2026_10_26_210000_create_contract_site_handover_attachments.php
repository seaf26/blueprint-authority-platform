<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_site_handover_attachments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('handover_revision_id');
            $table->foreign('handover_revision_id', 'csha_revision_fk')->references('id')->on('contract_site_handover_revisions')->restrictOnDelete();
            $table->uuid('handover_id');
            $table->uuid('contract_id');
            $table->uuid('project_id');
            $table->unsignedInteger('business_version');
            $table->uuid('file_version_id');
            $table->foreign('file_version_id', 'csha_file_version_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->uuid('uploaded_by_customer_account_id');
            $table->foreign('uploaded_by_customer_account_id', 'csha_uploader_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('command_id', 128)->unique();
            $table->timestampTz('recorded_at');
            $table->unique(['handover_revision_id', 'file_version_id'], 'csha_revision_file_unique');
            $table->index(['contract_id', 'handover_id', 'business_version'], 'csha_handover_version_idx');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_handover_attachments_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_handover_attachments_immutable_delete');
        Schema::dropIfExists('contract_site_handover_attachments');
    }

    /** @param 'mysql'|'mariadb'|'sqlite' $driver */
    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Contract handover evidence history requires MySQL or SQLite.');
        }

        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER contract_site_handover_attachments_immutable_update BEFORE UPDATE ON contract_site_handover_attachments BEGIN SELECT RAISE(ABORT, 'Contract handover attachments are append-only'); END");
            DB::unprepared("CREATE TRIGGER contract_site_handover_attachments_immutable_delete BEFORE DELETE ON contract_site_handover_attachments BEGIN SELECT RAISE(ABORT, 'Contract handover attachments are append-only'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER contract_site_handover_attachments_immutable_update BEFORE UPDATE ON contract_site_handover_attachments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract handover attachments are append-only'");
        DB::unprepared("CREATE TRIGGER contract_site_handover_attachments_immutable_delete BEFORE DELETE ON contract_site_handover_attachments FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract handover attachments are append-only'");
    }
};
