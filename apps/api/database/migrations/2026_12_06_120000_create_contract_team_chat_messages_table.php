<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Contract team chat (owner decision 2026-12-06): one informal channel per contract, readable and writable only by people who
 * can currently open the contract. Messages are kept with no automatic deletion and cannot be edited or removed. A message may
 * point at one formal record of the same contract; it never approves or changes that record.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_team_chat_messages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('author_customer_account_id')->constrained('customer_accounts', 'id', 'ctcm_author_fk')->restrictOnDelete();
            $table->foreignUuid('author_company_id')->constrained('companies', 'id', 'ctcm_company_fk')->restrictOnDelete();
            $table->string('author_role_reference', 64);
            $table->text('body');
            $table->string('linked_record_kind', 32)->nullable();
            $table->uuid('linked_record_id')->nullable();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('posted_at', 6);
            $table->timestampTz('created_at', 6);
            $table->index(['contract_id', 'posted_at'], 'ctcm_contract_posted');
        });

        DB::unprepared("CREATE TRIGGER contract_team_chat_messages_immutable_update BEFORE UPDATE ON contract_team_chat_messages FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract team chat messages are append only'");
        DB::unprepared("CREATE TRIGGER contract_team_chat_messages_immutable_delete BEFORE DELETE ON contract_team_chat_messages FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract team chat messages are append only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS contract_team_chat_messages_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_team_chat_messages_immutable_delete');
        Schema::dropIfExists('contract_team_chat_messages');
    }
};
