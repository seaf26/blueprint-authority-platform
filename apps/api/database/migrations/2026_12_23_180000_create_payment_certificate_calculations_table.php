<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 363, section 5: the calculation the Owner approved, kept as it was that day. Rows are only ever added;
        // that is enforced in code because the live database refuses triggers.
        Schema::create('payment_certificate_calculations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('contract_id');
            $table->uuid('claim_id')->unique('payment_certificate_claim_uq');
            $table->uuid('instruction_id')->unique('payment_certificate_instruction_uq');
            $table->unsignedInteger('certificate_number');
            $table->unsignedInteger('rules_version');
            $table->char('currency', 3);
            $table->bigInteger('calculated_minor');
            $table->unsignedBigInteger('approved_minor');
            $table->text('reason')->nullable();
            $table->char('calculation_digest', 64);
            $table->json('calculation');
            $table->uuid('approved_by_customer_account_id');
            $table->timestampTz('approved_at');
            $table->timestampTz('created_at');
            // Two approvals at the same moment can never take the same number.
            $table->unique(['contract_id', 'certificate_number'], 'payment_certificate_number_uq');
            $table->foreign('contract_id', 'payment_certificate_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('claim_id', 'payment_certificate_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('instruction_id', 'payment_certificate_instruction_fk')->references('id')->on('payment_ipc_claim_owner_instructions')->restrictOnDelete();
            $table->foreign('approved_by_customer_account_id', 'payment_certificate_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        // The frozen calculation is the evidence of the amount; a file may still be added.
        Schema::table('payment_ipc_claim_approved_payables', function (Blueprint $table): void {
            $table->uuid('evidence_file_version_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_certificate_calculations');
        // evidence_file_version_id stays optional: payables without a file may exist and their history cannot be changed.
    }
};
