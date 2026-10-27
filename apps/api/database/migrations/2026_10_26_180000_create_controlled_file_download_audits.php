<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('controlled_file_download_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id')->index();
            $table->string('event_type', 24);
            $table->uuid('file_version_id')->index();
            $table->uuid('project_id')->index();
            $table->uuid('tender_package_id')->index();
            $table->unsignedInteger('package_business_version');
            $table->uuid('actor_customer_account_id')->index();
            $table->uuid('company_id')->index();
            $table->unsignedBigInteger('bytes_sent')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['delivery_id', 'event_type'], 'controlled_file_download_event_once');
        });

        DB::unprepared("CREATE TRIGGER controlled_file_download_audits_immutable_update BEFORE UPDATE ON controlled_file_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'File download audit history is append-only'");
        DB::unprepared("CREATE TRIGGER controlled_file_download_audits_immutable_delete BEFORE DELETE ON controlled_file_download_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'File download audit history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_download_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_download_audits_immutable_delete');
        Schema::dropIfExists('controlled_file_download_audits');
    }
};
