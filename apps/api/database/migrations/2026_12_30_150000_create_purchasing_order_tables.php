<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 382: purchase orders, their versions and lines, and the company's own VAT rates (empty until typed). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchasing_rules', function (Blueprint $table): void {
            // Typed by the company, never supplied by the app. Empty: not set yet.
            $table->decimal('vat_materials_percent', 5, 2)->nullable();
            $table->decimal('vat_delivery_percent', 5, 2)->nullable();
        });

        Schema::create('purchasing_orders', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('price_request_id')->constrained('purchasing_price_requests', indexName: 'purch_po_rfq_fk')->restrictOnDelete();
            $table->foreignUuid('offer_id')->constrained('purchasing_price_asks', indexName: 'purch_po_offer_fk')->restrictOnDelete();
            $table->foreignUuid('supplier_id')->constrained('purchasing_suppliers', indexName: 'purch_po_supplier_fk')->restrictOnDelete();
            $table->unsignedInteger('order_number');
            $table->string('supplier_name', 160);
            $table->char('currency', 3);
            $table->string('status', 20); // draft | sent | closed | cancelled
            $table->unsignedSmallInteger('latest_version');
            $table->unsignedSmallInteger('sent_version')->nullable();
            // The highest total a person with that right has agreed to, before tax.
            $table->unsignedBigInteger('approved_total_minor');
            $table->uuid('created_by_customer_account_id');
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['company_id', 'order_number'], 'purch_po_number_uq');
            $table->index(['contract_id', 'company_id', 'status'], 'purch_po_status_idx');
        });

        Schema::create('purchasing_order_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('order_id');
            $table->unsignedSmallInteger('version');
            $table->string('state', 20); // ready | waiting-director | sent-back | dropped | sent | replaced
            $table->string('reason', 1000)->nullable();
            $table->string('deliver_to', 300);
            $table->date('deliver_by');
            $table->unsignedSmallInteger('payment_days')->nullable();
            $table->string('note', 1000)->nullable();
            $table->unsignedBigInteger('delivery_minor');
            $table->unsignedBigInteger('total_minor');
            $table->decimal('vat_materials_percent', 5, 2)->nullable();
            $table->decimal('vat_delivery_percent', 5, 2)->nullable();
            $table->uuid('made_by_customer_account_id');
            $table->timestampTz('made_at');
            $table->string('decision', 20)->nullable();
            $table->uuid('decided_by_customer_account_id')->nullable();
            $table->timestampTz('decided_at')->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->string('sent_how', 10)->nullable(); // email | paper
            $table->uuid('sent_by_customer_account_id')->nullable();
            $table->timestampTz('sent_at')->nullable();
            $table->string('email', 255)->nullable();
            $table->string('reply_to', 255)->nullable();
            $table->timestampTz('last_emailed_at')->nullable();
            $table->timestampTz('email_failed_at')->nullable();
            $table->foreign('order_id', 'purch_po_version_fk')->references('id')->on('purchasing_orders')->restrictOnDelete();
            $table->unique(['order_id', 'version'], 'purch_po_version_uq');
        });

        Schema::create('purchasing_order_lines', function (Blueprint $table): void {
            $table->uuid('version_id');
            // The same id in every version, so a delivery can follow a material through changes.
            $table->uuid('line_id');
            $table->unsignedTinyInteger('position');
            $table->string('material', 160);
            $table->string('detail', 200)->nullable();
            $table->string('unit', 20);
            $table->decimal('quantity', 18, 3);
            $table->unsignedBigInteger('unit_price_minor');
            $table->primary(['version_id', 'line_id'], 'purch_po_line_pk');
            $table->foreign('version_id', 'purch_po_line_version_fk')->references('id')->on('purchasing_order_versions')->restrictOnDelete();
            $table->foreign('line_id', 'purch_po_line_rfq_fk')->references('id')->on('purchasing_price_request_lines')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        foreach (['purchasing_order_lines', 'purchasing_order_versions', 'purchasing_orders'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('purchasing_rules', function (Blueprint $table): void {
            $table->dropColumn(['vat_materials_percent', 'vat_delivery_percent']);
        });
    }
};
