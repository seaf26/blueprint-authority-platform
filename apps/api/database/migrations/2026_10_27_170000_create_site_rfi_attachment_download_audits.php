<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_rfi_attachment_download_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id')->index();
            $table->string('event_type', 24);
            $table->uuid('file_version_id')->index('site_rfi_dl_file_idx');
            $table->uuid('project_id')->index('site_rfi_dl_project_idx');
            $table->uuid('contract_id')->index('site_rfi_dl_contract_idx');
            $table->uuid('rfi_id')->index('site_rfi_dl_rfi_idx');
            $table->string('owning_record_type', 40);
            $table->uuid('owning_record_id')->index('site_rfi_dl_owner_idx');
            $table->unsignedInteger('business_version');
            $table->unsignedBigInteger('actor_user_id');
            $table->uuid('actor_customer_account_id')->index('site_rfi_dl_actor_idx');
            $table->uuid('company_id')->index('site_rfi_dl_company_idx');
            $table->unsignedBigInteger('bytes_sent')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['delivery_id', 'event_type'], 'site_rfi_attachment_download_event_once');
        });

        DB::unprepared("CREATE TRIGGER site_rfi_attachment_download_audits_immutable_update BEFORE UPDATE ON site_rfi_attachment_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI attachment download audit history is append-only'");
        DB::unprepared("CREATE TRIGGER site_rfi_attachment_download_audits_immutable_delete BEFORE DELETE ON site_rfi_attachment_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI attachment download audit history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_rfi_attachment_download_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS site_rfi_attachment_download_audits_immutable_delete');
        Schema::dropIfExists('site_rfi_attachment_download_audits');
    }
};
