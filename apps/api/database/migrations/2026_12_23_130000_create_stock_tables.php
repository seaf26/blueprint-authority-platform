<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 366: a contractor company's own stores, materials, deliveries and hand-overs. Quantities only, no prices. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_stores', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('kind', 8); // main | site
            $table->uuid('project_id')->nullable();
            $table->uuid('contract_id')->nullable();
            $table->string('place_key', 36); // 'main' or the contract id: one store for each place
            $table->string('name', 120);
            $table->string('location', 200)->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->unique(['company_id', 'place_key'], 'stock_store_place_uq');
        });

        Schema::create('stock_materials', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('name_ar', 160)->nullable();
            $table->string('name_en', 160)->nullable();
            $table->string('unit', 20);
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->unique(['company_id', 'name_ar'], 'stock_material_ar_uq');
            $table->unique(['company_id', 'name_en'], 'stock_material_en_uq');
        });

        Schema::create('stock_balances', function (Blueprint $table): void {
            $table->uuid('store_id');
            $table->uuid('material_id');
            $table->uuid('company_id')->index('stock_balance_company_ix');
            $table->decimal('quantity', 18, 3)->default(0);
            $table->boolean('needs_count')->default(false);
            $table->timestamps();
            $table->primary(['store_id', 'material_id']);
        });

        Schema::create('stock_receipts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('material_id');
            $table->unsignedInteger('receipt_number');
            $table->string('state', 12); // on-hold | in-store | refused | taken-back
            $table->string('note_number', 60)->nullable();
            $table->string('supplier', 160)->nullable();
            $table->decimal('note_quantity', 18, 3);
            $table->decimal('counted_quantity', 18, 3);
            $table->decimal('refused_quantity', 18, 3);
            $table->string('refused_reason', 300)->nullable();
            $table->boolean('needs_inspection');
            $table->uuid('inspection_form_id')->nullable();
            $table->uuid('direct_issue_id')->nullable();
            $table->string('photo_object_id', 64)->nullable();
            $table->char('photo_checksum', 64)->nullable();
            $table->string('photo_media_type', 40)->nullable();
            $table->uuid('received_by_account_id');
            $table->timestamp('received_at');
            $table->timestamp('saved_on_site_at')->nullable();
            $table->string('taken_back_reason', 300)->nullable();
            $table->uuid('settled_by_account_id')->nullable();
            $table->timestamp('settled_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'receipt_number'], 'stock_receipt_number_uq');
            $table->index(['store_id', 'received_at'], 'stock_receipt_list_ix');
        });

        Schema::create('stock_issues', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('contract_id');
            $table->uuid('material_id');
            $table->uuid('work_item_id');
            $table->string('item_code', 128);
            $table->string('work_area', 160)->nullable();
            $table->unsignedInteger('issue_number');
            $table->string('state', 12); // asked | handed-over | confirmed | questioned | cancelled | taken-back
            $table->decimal('asked_quantity', 18, 3)->nullable();
            $table->decimal('quantity', 18, 3)->nullable();
            $table->boolean('over_plan')->default(false);
            $table->string('over_plan_reason', 300)->nullable();
            $table->uuid('asked_by_account_id')->nullable();
            $table->timestamp('asked_at')->nullable();
            $table->uuid('handed_by_account_id')->nullable();
            $table->timestamp('handed_at')->nullable();
            $table->uuid('hand_over_command_id')->nullable();
            $table->uuid('confirmed_by_account_id')->nullable();
            $table->timestamp('confirmed_at')->nullable();
            $table->string('question_reason', 300)->nullable();
            $table->string('taken_back_reason', 300)->nullable();
            $table->timestamp('saved_on_site_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'issue_number'], 'stock_issue_number_uq');
            $table->index(['store_id', 'state'], 'stock_issue_state_ix');
            $table->index(['contract_id', 'item_code', 'material_id'], 'stock_issue_item_ix');
        });

        Schema::create('stock_movements', function (Blueprint $table): void {
            $table->id(); // also the order they happened in
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('material_id');
            $table->string('kind', 12); // opening | receipt | issue | take-back
            $table->decimal('quantity', 18, 3); // signed
            $table->decimal('balance_after', 18, 3);
            $table->uuid('source_id');
            $table->string('reason', 300)->nullable();
            $table->uuid('recorded_by_account_id');
            $table->timestamp('recorded_at');
            $table->unique(['source_id', 'kind'], 'stock_movement_source_uq');
            $table->index(['store_id', 'material_id', 'id'], 'stock_movement_list_ix');
        });

        Schema::create('stock_plans', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('contract_id');
            $table->string('item_code', 128);
            $table->uuid('material_id');
            $table->decimal('quantity', 18, 3);
            $table->unsignedInteger('record_version');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->unique(['contract_id', 'item_code', 'material_id'], 'stock_plan_uq');
        });
    }

    public function down(): void
    {
        foreach (['stock_plans', 'stock_movements', 'stock_issues', 'stock_receipts', 'stock_balances', 'stock_materials', 'stock_stores'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
