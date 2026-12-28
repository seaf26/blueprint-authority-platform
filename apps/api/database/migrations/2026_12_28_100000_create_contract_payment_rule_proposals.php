<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 363, section 7: payment rules for a contract that is already signed. The Procurement Manager prepares them, the
        // Owner CEO and then the Contractor Director answer. Rows are only ever added; that is enforced in code because the
        // live database refuses triggers.
        Schema::create('contract_payment_rule_proposals', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->unsignedInteger('number');
            // 0 when the contract had no rules yet: only then are the starting figures typed.
            $table->unsignedInteger('replaces_rules_version');
            $table->json('rules');
            $table->json('starting_figures')->nullable();
            // Certificates approved the old way when this was prepared. One more makes the typed starting figures out of date.
            $table->unsignedInteger('certificates_counted');
            $table->char('content_digest', 64);
            $table->uuid('prepared_by_customer_account_id');
            $table->uuid('command_id')->unique('payment_rule_proposal_command_uq');
            $table->char('command_fingerprint', 64);
            $table->timestampTz('prepared_at');
            $table->timestampTz('created_at');
            $table->unique(['contract_id', 'number'], 'payment_rule_proposal_number_uq');
            $table->foreign('contract_id', 'payment_rule_proposal_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('prepared_by_customer_account_id', 'payment_rule_proposal_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('contract_payment_rule_answers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('proposal_id');
            $table->string('answer', 16);
            $table->string('role_reference', 64);
            $table->uuid('customer_account_id');
            $table->uuid('company_id');
            $table->char('content_digest', 64);
            $table->text('reason')->nullable();
            $table->uuid('command_id')->unique('payment_rule_answer_command_uq');
            $table->char('command_fingerprint', 64);
            $table->timestampTz('answered_at');
            $table->timestampTz('created_at');
            // Each party answers once, even when two people press at the same moment.
            $table->unique(['proposal_id', 'role_reference'], 'payment_rule_answer_once_uq');
            $table->foreign('proposal_id', 'payment_rule_answer_proposal_fk')->references('id')->on('contract_payment_rule_proposals')->restrictOnDelete();
            $table->foreign('customer_account_id', 'payment_rule_answer_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::table('contract_payment_rules', function (Blueprint $table): void {
            // Null for the rules signed inside the contract itself.
            $table->uuid('proposal_id')->nullable()->unique('contract_payment_rules_proposal_uq');
            $table->unsignedBigInteger('start_work_minor')->default(0);
            $table->unsignedBigInteger('start_advance_paid_minor')->default(0);
            $table->unsignedBigInteger('start_advance_recovered_minor')->default(0);
            $table->unsignedBigInteger('start_retention_held_minor')->default(0);
            // The last certificate worked out by the rules before these; 0 when there is none.
            $table->unsignedInteger('after_certificate_number')->default(0);
            $table->foreign('proposal_id', 'contract_payment_rules_proposal_fk')->references('id')->on('contract_payment_rule_proposals')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('contract_payment_rules', function (Blueprint $table): void {
            $table->dropForeign('contract_payment_rules_proposal_fk');
            $table->dropUnique('contract_payment_rules_proposal_uq');
            $table->dropColumn(['proposal_id', 'start_work_minor', 'start_advance_paid_minor', 'start_advance_recovered_minor', 'start_retention_held_minor', 'after_certificate_number']);
        });
        Schema::dropIfExists('contract_payment_rule_answers');
        Schema::dropIfExists('contract_payment_rule_proposals');
    }
};
