<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 380: lowest levels, use-by dates and requests between a company's own stores. Quantities only. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_levels', function (Blueprint $table): void {
            $table->uuid('store_id');
            $table->uuid('material_id')->index('stock_level_material_ix');
            $table->uuid('company_id');
            $table->decimal('quantity', 18, 3);
            // When the balance went below the level; null while it is not below.
            $table->timestamp('low_since')->nullable();
            $table->unsignedInteger('record_version');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->primary(['store_id', 'material_id']);
        });

        Schema::create('stock_use_by_dates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('material_id')->index('stock_use_by_material_ix');
            $table->uuid('receipt_id')->nullable(); // counts only while that delivery is in the store
            $table->date('use_by');
            $table->uuid('recorded_by_account_id');
            $table->timestamp('recorded_at');
            $table->timestamp('closed_at')->nullable();
            $table->uuid('closed_by_account_id')->nullable(); // null: the balance reached zero
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['store_id', 'closed_at', 'use_by'], 'stock_use_by_list_ix');
        });

        Schema::create('stock_move_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('from_store_id'); // the store that is asked
            $table->uuid('to_store_id');
            $table->uuid('material_id');
            $table->unsignedInteger('request_number'); // counted in the store that asks
            $table->string('state', 12); // asked | sent | declined | cancelled
            $table->decimal('quantity', 18, 3);
            $table->uuid('asked_by_account_id');
            $table->timestamp('asked_at');
            $table->uuid('move_id')->nullable();
            $table->uuid('answered_by_account_id')->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->string('declined_reason', 300)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['to_store_id', 'request_number'], 'stock_move_request_number_uq');
            $table->index(['from_store_id', 'state'], 'stock_move_request_from_ix');
            $table->index(['to_store_id', 'state'], 'stock_move_request_to_ix');
        });
    }

    public function down(): void
    {
        foreach (['stock_move_requests', 'stock_use_by_dates', 'stock_levels'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
