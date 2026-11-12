<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_document_content_delivery_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id')->index('pd_content_delivery_idx');
            $table->string('event_type', 24);
            $table->uuid('file_version_id')->index('pd_content_file_idx');
            $table->uuid('project_id')->index('pd_content_project_idx');
            $table->uuid('document_id')->index('pd_content_document_idx');
            $table->unsignedInteger('document_business_version');
            $table->unsignedBigInteger('actor_user_id')->index('pd_content_user_idx');
            $table->uuid('actor_customer_account_id')->index('pd_content_account_idx');
            $table->uuid('company_id')->index('pd_content_company_idx');
            $table->unsignedBigInteger('bytes_sent')->nullable();
            $table->timestampTz('occurred_at');
            $table->unique(['delivery_id', 'event_type'], 'project_document_delivery_event_once');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER project_document_delivery_audits_immutable_update BEFORE UPDATE ON project_document_content_delivery_audits BEGIN SELECT RAISE(ABORT, 'Project document delivery audit history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_document_delivery_audits_immutable_delete BEFORE DELETE ON project_document_content_delivery_audits BEGIN SELECT RAISE(ABORT, 'Project document delivery audit history is append-only'); END");
        } else {
            DB::unprepared("CREATE TRIGGER project_document_delivery_audits_immutable_update BEFORE UPDATE ON project_document_content_delivery_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project document delivery audit history is append-only'");
            DB::unprepared("CREATE TRIGGER project_document_delivery_audits_immutable_delete BEFORE DELETE ON project_document_content_delivery_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project document delivery audit history is append-only'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS project_document_delivery_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_document_delivery_audits_immutable_delete');
        Schema::dropIfExists('project_document_content_delivery_audits');
    }
};
