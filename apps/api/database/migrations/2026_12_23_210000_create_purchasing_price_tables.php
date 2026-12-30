<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 364 parts 4 and 5: price requests to suppliers, their offers, and the choice. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchasing_price_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('material_request_id')->constrained('purchasing_material_requests', indexName: 'purch_rfq_mr_fk')->restrictOnDelete();
            $table->unsignedInteger('request_number');
            $table->string('status', 30);
            $table->date('needed_by');
            $table->date('answer_by');
            $table->string('deliver_to', 300);
            $table->string('message', 1000)->nullable();
            $table->string('reply_to', 255);
            $table->char('currency', 3);
            $table->uuid('asked_by_customer_account_id');
            $table->timestampTz('asked_at');
            // The choice. The totals and the limit are kept as they were on the day it was made.
            $table->uuid('chosen_ask_id')->nullable();
            $table->unsignedBigInteger('chosen_total_minor')->nullable();
            $table->unsignedBigInteger('lowest_total_minor')->nullable();
            $table->unsignedBigInteger('buyer_limit_minor')->nullable();
            $table->string('not_lowest_reason', 1000)->nullable();
            $table->string('few_suppliers_reason', 1000)->nullable();
            $table->uuid('chosen_by_customer_account_id')->nullable();
            $table->timestampTz('chosen_at')->nullable();
            $table->string('decision', 20)->nullable();
            $table->uuid('decided_by_customer_account_id')->nullable();
            $table->timestampTz('decided_at')->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['company_id', 'request_number'], 'purch_rfq_number_uq');
            $table->index(['contract_id', 'company_id', 'status'], 'purch_rfq_status_idx');
        });

        Schema::create('purchasing_price_request_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('price_request_id');
            $table->uuid('material_request_line_id');
            $table->unsignedTinyInteger('position');
            $table->string('material', 160);
            $table->string('detail', 200)->nullable();
            $table->string('unit', 20);
            $table->decimal('quantity', 18, 3);
            $table->foreign('price_request_id', 'purch_rfq_line_fk')->references('id')->on('purchasing_price_requests')->restrictOnDelete();
            $table->unique(['price_request_id', 'position'], 'purch_rfq_line_uq');
            $table->index('material_request_line_id', 'purch_rfq_line_mr_idx');
        });

        Schema::create('purchasing_price_asks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('price_request_id');
            $table->uuid('supplier_id');
            // As they were when asked: the supplier list may change later.
            $table->string('supplier_name', 160);
            $table->string('email', 255)->nullable();
            $table->string('state', 20);
            $table->unsignedBigInteger('delivery_minor')->nullable();
            $table->date('arrives_by')->nullable();
            $table->date('valid_until')->nullable();
            $table->unsignedSmallInteger('payment_days')->nullable();
            $table->string('note', 1000)->nullable();
            $table->uuid('file_version_id')->nullable();
            $table->string('file_name', 255)->nullable();
            $table->timestampTz('asked_at');
            $table->timestampTz('last_emailed_at')->nullable();
            $table->timestampTz('email_failed_at')->nullable();
            $table->unsignedSmallInteger('reminders')->default(0);
            $table->timestampTz('answered_at')->nullable();
            $table->uuid('answered_by_customer_account_id')->nullable();
            $table->foreign('price_request_id', 'purch_ask_rfq_fk')->references('id')->on('purchasing_price_requests')->restrictOnDelete();
            $table->foreign('supplier_id', 'purch_ask_supplier_fk')->references('id')->on('purchasing_suppliers')->restrictOnDelete();
            $table->unique(['price_request_id', 'supplier_id'], 'purch_ask_supplier_uq');
        });

        Schema::create('purchasing_offer_prices', function (Blueprint $table): void {
            $table->uuid('ask_id');
            $table->uuid('line_id');
            $table->unsignedBigInteger('unit_price_minor');
            $table->primary(['ask_id', 'line_id'], 'purch_offer_price_pk');
            $table->foreign('ask_id', 'purch_offer_ask_fk')->references('id')->on('purchasing_price_asks')->restrictOnDelete();
            $table->foreign('line_id', 'purch_offer_line_fk')->references('id')->on('purchasing_price_request_lines')->restrictOnDelete();
        });
    }

    public function down(): void
    {
        foreach (['purchasing_offer_prices', 'purchasing_price_asks', 'purchasing_price_request_lines', 'purchasing_price_requests'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
