<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 383: what arrived on a purchase order. A line that entered a store points to that store's own receipt. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchasing_deliveries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('order_id')->constrained('purchasing_orders', indexName: 'purch_del_order_fk')->restrictOnDelete();
            $table->unsignedSmallInteger('delivery_number');
            $table->unsignedSmallInteger('order_version');
            $table->string('note_number', 60)->nullable();
            $table->uuid('received_by_customer_account_id');
            $table->timestampTz('received_at');
            $table->timestampTz('saved_on_site_at')->nullable();
            $table->string('photo_object_id', 64)->nullable();
            $table->char('photo_checksum', 64)->nullable();
            $table->string('photo_media_type', 40)->nullable();
            $table->timestampsTz();
            $table->unique(['order_id', 'delivery_number'], 'purch_del_number_uq');
        });

        Schema::create('purchasing_delivery_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('delivery_id');
            $table->uuid('order_line_id');
            $table->decimal('note_quantity', 18, 3);
            $table->decimal('counted_quantity', 18, 3);
            $table->decimal('refused_quantity', 18, 3);
            $table->string('refused_reason', 300)->nullable();
            $table->boolean('needs_inspection');
            $table->uuid('inspection_form_id')->nullable();
            $table->uuid('stock_receipt_id')->nullable();
            $table->string('taken_back_reason', 300)->nullable();
            $table->uuid('taken_back_by_customer_account_id')->nullable();
            $table->timestampTz('taken_back_at')->nullable();
            $table->foreign('delivery_id', 'purch_del_line_fk')->references('id')->on('purchasing_deliveries')->restrictOnDelete();
            $table->foreign('order_line_id', 'purch_del_line_material_fk')->references('id')->on('purchasing_price_request_lines')->restrictOnDelete();
            $table->foreign('stock_receipt_id', 'purch_del_line_receipt_fk')->references('id')->on('stock_receipts')->restrictOnDelete();
            $table->unique(['delivery_id', 'order_line_id'], 'purch_del_line_uq');
            $table->unique('stock_receipt_id', 'purch_del_receipt_uq');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('purchasing_delivery_lines');
        Schema::dropIfExists('purchasing_deliveries');
    }
};
