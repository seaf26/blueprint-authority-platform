<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_inspection_correction_evidence', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('inspection_request_id');
            $table->foreign('inspection_request_id', 'sice_ir_fk')->references('id')->on('site_inspection_requests')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            // FileVersion remains owned by Controlled Evidence; Site persists only its immutable resolved pin.
            $table->uuid('file_version_id');
            $table->json('evidence_ref');
            $table->timestampTz('created_at');

            $table->unique(['inspection_request_id', 'business_version', 'file_version_id'], 'sice_exact_version_unique');
        });

        Schema::create('site_inspection_correction_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('inspection_request_id');
            $table->foreign('inspection_request_id', 'sicc_ir_fk')->references('id')->on('site_inspection_requests')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'sicc_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'sicc_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        foreach (['site_inspection_correction_evidence', 'site_inspection_correction_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site correction history is append-only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site correction history is append-only'");
        }
    }

    public function down(): void
    {
        foreach (['site_inspection_correction_evidence', 'site_inspection_correction_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_inspection_correction_commands');
        Schema::dropIfExists('site_inspection_correction_evidence');
    }
};
