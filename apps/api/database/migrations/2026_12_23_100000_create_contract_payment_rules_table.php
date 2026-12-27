<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 363: the money rules both parties sign. Retention itself stays on contracts.retention_basis_points.
        // Editable only while the contract is a Draft; enforced in code because the live database refuses triggers.
        Schema::create('contract_payment_rules', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('rules_version')->default(1);
            $table->unsignedSmallInteger('advance_basis_points');
            $table->unsignedSmallInteger('recovery_basis_points');
            $table->unsignedSmallInteger('retention_limit_basis_points')->nullable();
            $table->unsignedSmallInteger('completion_release_basis_points');
            $table->boolean('has_vat');
            $table->unsignedSmallInteger('vat_basis_points')->nullable();
            $table->boolean('vat_after_recovery')->nullable();
            $table->boolean('vat_after_retention')->nullable();
            $table->json('deductions');
            $table->uuid('set_by_customer_account_id');
            $table->foreign('set_by_customer_account_id', 'contract_payment_rules_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampsTz();
            $table->unique(['contract_id', 'rules_version'], 'contract_payment_rules_version_unique');
        });

        // A party signs exact content. When a term changes after a signature, the same party must be able to sign the new
        // content; the old "once per role" index made that impossible and left the contract a Draft for good.
        Schema::table('contract_signatures', function (Blueprint $table): void {
            $table->unique(['contract_id', 'business_version', 'role_reference', 'content_digest'], 'contract_signature_once_per_content');
        });
        Schema::table('contract_signatures', function (Blueprint $table): void {
            $table->dropUnique('contract_signature_once_per_role');
        });
    }

    public function down(): void
    {
        Schema::table('contract_signatures', function (Blueprint $table): void {
            $table->unique(['contract_id', 'business_version', 'role_reference'], 'contract_signature_once_per_role');
        });
        Schema::table('contract_signatures', function (Blueprint $table): void {
            $table->dropUnique('contract_signature_once_per_content');
        });
        Schema::dropIfExists('contract_payment_rules');
    }
};
