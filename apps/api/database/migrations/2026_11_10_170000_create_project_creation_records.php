<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('project_creation_commands', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'project_creation_command_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->char('command_key_hash', 64);
            $table->char('command_fingerprint', 64);
            $table->uuid('project_id');
            $table->foreign('project_id', 'project_creation_command_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->json('result');
            $table->timestampTz('created_at');
            $table->unique(['actor_customer_account_id', 'command_key_hash'], 'project_creation_command_actor_key_uq');
            $table->unique('project_id', 'project_creation_command_project_uq');
        });

        Schema::create('project_creation_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->foreign('project_id', 'project_creation_audit_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'project_creation_audit_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreignId('actor_customer_user_id')->constrained('users')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'project_creation_audit_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->string('action', 64);
            $table->string('project_status', 64);
            $table->timestampTz('occurred_at');
            $table->index(['project_id', 'occurred_at'], 'project_creation_audit_history_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER project_creation_commands_immutable_update BEFORE UPDATE ON project_creation_commands BEGIN SELECT RAISE(ABORT, 'Project creation command history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_creation_commands_immutable_delete BEFORE DELETE ON project_creation_commands BEGIN SELECT RAISE(ABORT, 'Project creation command history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_creation_audits_immutable_update BEFORE UPDATE ON project_creation_audits BEGIN SELECT RAISE(ABORT, 'Project creation audit history is append-only'); END");
            DB::unprepared("CREATE TRIGGER project_creation_audits_immutable_delete BEFORE DELETE ON project_creation_audits BEGIN SELECT RAISE(ABORT, 'Project creation audit history is append-only'); END");
        } else {
            DB::unprepared("CREATE TRIGGER project_creation_commands_immutable_update BEFORE UPDATE ON project_creation_commands FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project creation command history is append-only'");
            DB::unprepared("CREATE TRIGGER project_creation_commands_immutable_delete BEFORE DELETE ON project_creation_commands FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project creation command history is append-only'");
            DB::unprepared("CREATE TRIGGER project_creation_audits_immutable_update BEFORE UPDATE ON project_creation_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project creation audit history is append-only'");
            DB::unprepared("CREATE TRIGGER project_creation_audits_immutable_delete BEFORE DELETE ON project_creation_audits FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Project creation audit history is append-only'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS project_creation_audits_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_creation_audits_immutable_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS project_creation_commands_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS project_creation_commands_immutable_delete');
        Schema::dropIfExists('project_creation_audits');
        Schema::dropIfExists('project_creation_commands');
    }
};
