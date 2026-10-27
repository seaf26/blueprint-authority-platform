<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_rfis', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->string('subject', 255);
            $table->text('question');
            $table->json('drawing_refs');
            $table->json('attachment_refs');
            $table->string('state', 32);
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->timestampTz('submitted_at');
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'state', 'submitted_at'], 'site_rfi_contract_state_lookup');
        });

        Schema::create('site_rfi_routes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('rfi_id')->constrained('site_rfis')->restrictOnDelete();
            $table->foreignUuid('assigned_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('assigned_by_company_id');
            $table->foreignUuid('assigned_to_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('assigned_to_company_id');
            $table->uuid('execution_appointment_id');
            $table->timestampTz('assigned_at');
            $table->unsignedInteger('business_version');
            $table->timestampTz('created_at');

            $table->unique(['rfi_id', 'business_version'], 'site_rfi_route_rfi_version_unique');
            $table->index(['assigned_to_customer_account_id', 'assigned_at'], 'site_rfi_route_assignee_lookup');
        });

        Schema::create('site_rfi_answers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('rfi_id')->unique()->constrained('site_rfis')->restrictOnDelete();
            $table->text('answer');
            $table->uuid('design_drawing_id');
            $table->uuid('design_revision_id');
            $table->unsignedInteger('design_revision_business_version');
            $table->uuid('design_file_version_id');
            $table->json('attachment_refs');
            $table->foreignUuid('responded_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('responded_by_company_id');
            $table->timestampTz('issued_at');
            $table->unsignedInteger('business_version');
            $table->timestampTz('created_at');

            $table->index(['design_drawing_id', 'design_revision_id'], 'site_rfi_answer_design_revision_lookup');
        });

        Schema::create('site_rfi_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('rfi_id')->constrained('site_rfis')->restrictOnDelete();
            $table->string('action', 48);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_rfi_question_source_immutable BEFORE UPDATE ON site_rfis FOR EACH ROW BEGIN IF NOT (NEW.project_id <=> OLD.project_id) OR NOT (NEW.contract_id <=> OLD.contract_id) OR NOT (NEW.contract_business_version <=> OLD.contract_business_version) OR NOT (NEW.subject <=> OLD.subject) OR NOT (NEW.question <=> OLD.question) OR NOT (NEW.drawing_refs <=> OLD.drawing_refs) OR NOT (NEW.attachment_refs <=> OLD.attachment_refs) OR NOT (NEW.submitted_by_customer_account_id <=> OLD.submitted_by_customer_account_id) OR NOT (NEW.submitted_by_company_id <=> OLD.submitted_by_company_id) OR NOT (NEW.submitted_at <=> OLD.submitted_at) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI original question is immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER site_rfi_no_delete BEFORE DELETE ON site_rfis FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI history is immutable'");
        DB::unprepared("CREATE TRIGGER site_rfi_route_immutable_update BEFORE UPDATE ON site_rfi_routes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI routing history is immutable'");
        DB::unprepared("CREATE TRIGGER site_rfi_route_immutable_delete BEFORE DELETE ON site_rfi_routes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI routing history is immutable'");
        DB::unprepared("CREATE TRIGGER site_rfi_answer_immutable_update BEFORE UPDATE ON site_rfi_answers FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI answers are immutable'");
        DB::unprepared("CREATE TRIGGER site_rfi_answer_immutable_delete BEFORE DELETE ON site_rfi_answers FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site RFI answers are immutable'");
    }

    public function down(): void
    {
        foreach (['site_rfi_answer_immutable_delete', 'site_rfi_answer_immutable_update', 'site_rfi_route_immutable_delete', 'site_rfi_route_immutable_update', 'site_rfi_no_delete', 'site_rfi_question_source_immutable'] as $trigger) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$trigger}");
        }

        Schema::dropIfExists('site_rfi_commands');
        Schema::dropIfExists('site_rfi_answers');
        Schema::dropIfExists('site_rfi_routes');
        Schema::dropIfExists('site_rfis');
    }
};
