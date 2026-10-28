<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_daily_reports', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('root_report_id')->nullable();
            $table->uuid('corrects_report_id')->nullable();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sdr_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sdr_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->foreignUuid('author_customer_account_id')->constrained('customer_accounts', 'id', 'sdr_author_fk')->restrictOnDelete();
            $table->uuid('author_company_id');
            $table->date('report_date')->nullable();
            $table->json('content');
            $table->string('state', 16);
            $table->text('correction_reason')->nullable();
            $table->timestampTz('submitted_at')->nullable();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->foreign('root_report_id', 'sdr_root_fk')->references('id')->on('site_daily_reports')->restrictOnDelete();
            $table->foreign('corrects_report_id', 'sdr_corrects_fk')->references('id')->on('site_daily_reports')->restrictOnDelete();
            $table->index(['contract_id', 'report_date'], 'sdr_contract_date');
        });

        Schema::create('site_daily_report_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('daily_report_id')->constrained('site_daily_reports', 'id', 'sdrc_report_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sdrc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_daily_reports_issued_immutable BEFORE UPDATE ON site_daily_reports FOR EACH ROW BEGIN IF OLD.state = 'issued' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Site daily reports are immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER site_daily_reports_immutable_delete BEFORE DELETE ON site_daily_reports FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site daily report history is immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_daily_reports_issued_immutable');
        DB::unprepared('DROP TRIGGER IF EXISTS site_daily_reports_immutable_delete');
        Schema::dropIfExists('site_daily_report_commands');
        Schema::dropIfExists('site_daily_reports');
    }
};
