<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_grade_disputes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('inspection_request_id')->constrained('site_inspection_requests', 'id', 'sgd_ir_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sgd_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'sgd_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->char('original_grade', 1);
            $table->uuid('original_decision_id');
            $table->unsignedInteger('original_decision_business_version');
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'sgd_submitter_fk')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->text('reason');
            $table->json('evidence_refs');
            $table->string('status', 32);
            $table->timestampTz('submitted_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'inspection_request_id'], 'sgd_scope_ir_lookup');
            $table->index(['original_decision_id', 'original_grade'], 'sgd_original_decision_lookup');
        });

        Schema::create('site_grade_dispute_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('grade_dispute_id')->constrained('site_grade_disputes', 'id', 'sgdc_dispute_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sgdc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sgdc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        foreach (['site_grade_disputes', 'site_grade_dispute_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site grade dispute history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site grade dispute history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['site_grade_dispute_commands', 'site_grade_disputes'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
        }
        Schema::dropIfExists('site_grade_dispute_commands');
        Schema::dropIfExists('site_grade_disputes');
    }
};
