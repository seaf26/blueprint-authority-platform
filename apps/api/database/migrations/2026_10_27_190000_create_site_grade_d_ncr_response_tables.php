<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_grade_d_ncr_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('ncr_id')->constrained('site_ncrs', 'id', 'sgdnr_ncr_fk')->restrictOnDelete();
            $table->text('action_taken');
            $table->timestampTz('completed_at');
            $table->timestampTz('submitted_at');
            $table->json('evidence_refs');
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'sgdnr_actor_fk')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->unsignedInteger('business_version');
            $table->timestampTz('created_at');
            $table->unique(['ncr_id', 'business_version'], 'sgdnr_ncr_version_uq');
        });

        Schema::create('site_grade_d_ncr_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('action', 32);
            $table->uuid('record_id');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sgdnc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('site_grade_d_ncr_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('ncr_id')->constrained('site_ncrs', 'id', 'sgdnd_ncr_fk')->restrictOnDelete();
            $table->foreignUuid('response_id')->constrained('site_grade_d_ncr_responses', 'id', 'sgdnd_response_fk')->restrictOnDelete();
            $table->unsignedInteger('response_business_version');
            $table->string('decision', 32);
            $table->text('reason');
            $table->text('further_instructions')->nullable();
            $table->json('evidence_refs');
            $table->foreignUuid('decided_by_customer_account_id')->constrained('customer_accounts', 'id', 'sgdnd_actor_fk')->restrictOnDelete();
            $table->uuid('decided_by_company_id');
            $table->unsignedInteger('business_version');
            $table->timestampTz('decided_at');
            $table->timestampTz('created_at');
            $table->unique(['ncr_id', 'business_version'], 'sgdnd_ncr_version_uq');
        });

        foreach (['site_grade_d_ncr_responses', 'site_grade_d_ncr_commands', 'site_grade_d_ncr_decisions'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade D NCR history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade D NCR history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['site_grade_d_ncr_decisions', 'site_grade_d_ncr_responses', 'site_grade_d_ncr_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_grade_d_ncr_decisions');
        Schema::dropIfExists('site_grade_d_ncr_commands');
        Schema::dropIfExists('site_grade_d_ncr_responses');
    }
};
