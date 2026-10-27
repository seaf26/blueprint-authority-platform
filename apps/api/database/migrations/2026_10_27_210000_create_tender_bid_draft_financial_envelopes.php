<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_draft_financial_envelopes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('draft_id')->unique();
            $table->uuid('tender_package_id');
            $table->uuid('project_id');
            $table->uuid('company_id');
            $table->uuid('registration_id');
            $table->uuid('created_by_customer_account_id');
            $table->string('command_id', 128)->unique();
            $table->char('content_sha256', 64);
            $table->binary('ciphertext');
            $table->binary('nonce', 12);
            $table->binary('authentication_tag', 16);
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'company_id'], 'tender_financial_envelope_once_per_bidder');
            $table->index(['tender_package_id', 'company_id', 'registration_id'], 'tender_financial_envelope_scope_idx');
            $table->foreign('draft_id', 'tender_financial_envelope_draft_fk')->references('id')->on('tender_bid_drafts')->restrictOnDelete();
            $table->foreign('tender_package_id', 'tender_financial_envelope_package_fk')->references('id')->on('tender_packages')->restrictOnDelete();
            $table->foreign('project_id', 'tender_financial_envelope_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->foreign('company_id', 'tender_financial_envelope_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->foreign('registration_id', 'tender_financial_envelope_registration_fk')->references('id')->on('tender_registrations')->restrictOnDelete();
            $table->foreign('created_by_customer_account_id', 'tender_financial_envelope_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        foreach (['update', 'delete'] as $operation) {
            DB::unprepared(DB::connection()->getDriverName() === 'sqlite'
                ? "CREATE TRIGGER tender_financial_envelope_immutable_{$operation} BEFORE ".strtoupper($operation)." ON tender_bid_draft_financial_envelopes BEGIN SELECT RAISE(ABORT, 'Tender financial envelope is immutable'); END"
                : "CREATE TRIGGER tender_financial_envelope_immutable_{$operation} BEFORE ".strtoupper($operation)." ON tender_bid_draft_financial_envelopes FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender financial envelope is immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_financial_envelope_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_financial_envelope_immutable_delete');
        Schema::dropIfExists('tender_bid_draft_financial_envelopes');
    }
};
