<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 381: what one unit of a BOQ item needs, copied once from the rate library, and questions about what was used. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_item_links', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('contract_id');
            $table->string('item_code', 128);
            // Copied from the library on the day of the link; a later change there does not reach this row.
            $table->string('rate_code', 64);
            $table->string('rate_name', 420);
            $table->string('unit', 32);
            $table->json('materials');
            $table->uuid('linked_by_account_id');
            $table->timestamp('linked_at');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['contract_id', 'item_code'], 'stock_item_link_uq');
        });

        Schema::create('stock_use_questions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('contract_id');
            $table->string('item_code', 128);
            $table->uuid('material_id');
            $table->unsignedInteger('question_number');
            $table->string('state', 16); // asked | answered | withdrawn
            $table->decimal('not_explained', 18, 3);
            $table->uuid('asked_by_account_id');
            $table->timestamp('asked_at');
            $table->string('answer', 300)->nullable();
            $table->uuid('answered_by_account_id')->nullable();
            $table->timestamp('answered_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'question_number'], 'stock_use_question_uq');
            $table->index(['store_id', 'state'], 'stock_use_question_state_ix');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('stock_use_questions');
        Schema::dropIfExists('stock_item_links');
    }
};
