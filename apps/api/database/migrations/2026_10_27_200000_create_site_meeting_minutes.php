<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_meeting_minutes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'smm_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'smm_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->string('meeting_type', 100);
            $table->date('meeting_date');
            $table->json('attendee_account_ids');
            $table->text('agenda');
            $table->json('decisions');
            $table->json('issued_file_version_ids');
            $table->json('required_signature_account_ids');
            $table->foreignUuid('issued_by_customer_account_id')->constrained('customer_accounts', 'id', 'smm_issuer_fk')->restrictOnDelete();
            $table->uuid('issued_by_company_id');
            $table->timestampTz('issued_at');
            $table->foreignUuid('supersedes_minutes_id')->nullable()->constrained('site_meeting_minutes', 'id', 'smm_supersedes_fk')->restrictOnDelete();
            $table->unsignedInteger('supersedes_business_version')->nullable();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestampTz('created_at');
            $table->index(['contract_id', 'meeting_date'], 'smm_contract_date_idx');
        });

        Schema::create('site_meeting_actions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('meeting_minutes_id')->constrained('site_meeting_minutes', 'id', 'sma_minutes_fk')->restrictOnDelete();
            $table->unsignedInteger('meeting_minutes_business_version');
            $table->text('title');
            $table->foreignUuid('owner_customer_account_id')->constrained('customer_accounts', 'id', 'sma_owner_fk')->restrictOnDelete();
            $table->uuid('owner_company_id');
            $table->date('due_date');
            $table->unsignedInteger('business_version');
            $table->timestampTz('created_at');
            $table->index(['meeting_minutes_id', 'due_date'], 'sma_minutes_due_idx');
        });

        Schema::create('site_meeting_action_completions', function (Blueprint $table): void {
            $table->foreignUuid('action_id')->primary()->constrained('site_meeting_actions', 'id', 'smac_action_fk')->restrictOnDelete();
            $table->json('completion_evidence_file_version_ids');
            $table->foreignUuid('completed_by_customer_account_id')->constrained('customer_accounts', 'id', 'smac_actor_fk')->restrictOnDelete();
            $table->uuid('completed_by_company_id');
            $table->timestampTz('completed_at');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
        });

        Schema::create('site_meeting_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->string('command_type', 64);
            $table->foreignUuid('meeting_minutes_id')->constrained('site_meeting_minutes', 'id', 'smc_minutes_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'smc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        $this->appendOnly('site_meeting_minutes');
        $this->appendOnly('site_meeting_actions');
        $this->appendOnly('site_meeting_action_completions');
        $this->appendOnly('site_meeting_commands');
    }

    public function down(): void
    {
        foreach (['site_meeting_minutes', 'site_meeting_actions', 'site_meeting_action_completions', 'site_meeting_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_meeting_commands');
        Schema::dropIfExists('site_meeting_action_completions');
        Schema::dropIfExists('site_meeting_actions');
        Schema::dropIfExists('site_meeting_minutes');
    }

    private function appendOnly(string $table): void
    {
        DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Site meeting history is immutable'");
        DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Issued Site meeting history is immutable'");
    }
};
