<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 363, part 4: the % done of an approved variation that one payment claim asks for, and what the Quantity
        // Surveyor and the Resident Engineer made of it. Each step is written once; that is enforced in code because the
        // live database refuses triggers.
        Schema::create('payment_ipc_claim_variation_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('claim_id')->unique('payment_variation_line_claim_uq');
            $table->uuid('contract_id');
            $table->uuid('variation_order_id');
            $table->unsignedInteger('variation_business_version');
            $table->unsignedBigInteger('value_minor');
            $table->unsignedSmallInteger('claimed_basis_points');
            $table->unsignedSmallInteger('checked_basis_points')->nullable();
            $table->text('checked_reason')->nullable();
            $table->unsignedSmallInteger('certified_basis_points')->nullable();
            $table->text('certified_reason')->nullable();
            $table->timestampTz('returned_at')->nullable();
            $table->uuid('returned_by_customer_account_id')->nullable();
            $table->text('returned_reason')->nullable();
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->index(['contract_id', 'variation_order_id'], 'payment_variation_line_order_idx');
            $table->foreign('claim_id', 'payment_variation_line_claim_fk')->references('id')->on('payment_ipc_claims')->restrictOnDelete();
            $table->foreign('contract_id', 'payment_variation_line_contract_fk')->references('id')->on('contracts')->restrictOnDelete();
            $table->foreign('variation_order_id', 'payment_variation_line_order_fk')->references('id')->on('payment_variation_orders')->restrictOnDelete();
            $table->foreign('returned_by_customer_account_id', 'payment_variation_line_return_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_ipc_claim_variation_lines');
    }
};
