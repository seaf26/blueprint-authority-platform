<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 372: returns from the work, moves between stores, counts and waste. Quantities only, no money value. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('stock_settings', function (Blueprint $table): void {
            $table->uuid('company_id')->primary();
            // Null: not set, so the Contractor Director approves every loss.
            $table->decimal('loss_limit_pct', 5, 2)->nullable();
            $table->unsignedInteger('record_version');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
        });

        Schema::create('stock_returns', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('contract_id');
            $table->uuid('material_id');
            $table->uuid('work_item_id');
            $table->string('item_code', 128);
            $table->unsignedInteger('return_number');
            $table->string('state', 12); // in-store | taken-back
            $table->decimal('quantity', 18, 3);
            $table->uuid('returned_by_account_id');
            $table->timestamp('returned_at');
            $table->timestamp('saved_on_site_at')->nullable();
            $table->string('taken_back_reason', 300)->nullable();
            $table->uuid('taken_back_by_account_id')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'return_number'], 'stock_return_number_uq');
            $table->index(['contract_id', 'item_code', 'material_id'], 'stock_return_item_ix');
        });

        Schema::create('stock_moves', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('from_store_id');
            $table->uuid('to_store_id');
            $table->uuid('material_id');
            $table->unsignedInteger('move_number'); // counted in the sending store
            $table->string('state', 12); // on-road | received | difference | director | settled | taken-back
            $table->decimal('sent_quantity', 18, 3);
            $table->decimal('arrived_quantity', 18, 3)->nullable();
            $table->string('carrier', 160)->nullable();
            $table->uuid('sent_by_account_id');
            $table->timestamp('sent_at');
            $table->timestamp('saved_on_site_at')->nullable();
            $table->uuid('received_by_account_id')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->uuid('receive_command_id')->nullable();
            // The Site Manager sent or counted it, so the Contractor Director settles the difference.
            $table->boolean('manager_involved')->default(false);
            $table->string('outcome', 12)->nullable(); // lost | sender | receiver
            $table->string('settle_reason', 300)->nullable();
            $table->uuid('settled_by_account_id')->nullable();
            $table->timestamp('settled_at')->nullable();
            $table->uuid('director_approved_by_account_id')->nullable();
            $table->timestamp('director_approved_at')->nullable();
            $table->string('sent_back_reason', 300)->nullable();
            $table->string('taken_back_reason', 300)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['from_store_id', 'move_number'], 'stock_move_number_uq');
            $table->index(['from_store_id', 'state'], 'stock_move_from_ix');
            $table->index(['to_store_id', 'state'], 'stock_move_to_ix');
        });

        Schema::create('stock_counts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->unsignedInteger('count_number');
            $table->string('state', 12); // counting | explain | waiting | approved | recount | cancelled
            $table->uuid('counted_by_account_id');
            $table->timestamp('started_at');
            // The store's last movement when the count started: a later one of the same material is pointed out.
            $table->unsignedBigInteger('started_after_movement_id')->default(0);
            $table->timestamp('counted_at')->nullable();
            $table->timestamp('saved_on_site_at')->nullable();
            $table->uuid('submit_command_id')->nullable();
            $table->json('left_out_material_ids')->nullable();
            $table->string('reason', 300)->nullable();
            $this->approvals($table);
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'count_number'], 'stock_count_number_uq');
            $table->index(['store_id', 'state'], 'stock_count_state_ix');
        });

        Schema::create('stock_count_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('count_id');
            $table->uuid('material_id')->index('stock_count_line_material_ix');
            $table->decimal('app_quantity', 18, 3);
            $table->decimal('counted_quantity', 18, 3);
            $table->decimal('waste_waiting', 18, 3)->default(0); // already taken off app_quantity
            $table->boolean('moved_while_counting')->default(false);
            $table->unique(['count_id', 'material_id'], 'stock_count_line_uq');
        });

        Schema::create('stock_waste', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('store_id');
            $table->uuid('material_id');
            $table->unsignedInteger('waste_number');
            $table->string('place', 8); // store | work
            $table->uuid('contract_id')->nullable();
            $table->uuid('work_item_id')->nullable();
            $table->string('item_code', 128)->nullable();
            $table->string('work_area', 160)->nullable();
            $table->string('state', 12); // waiting | approved | refused | taken-back
            $table->decimal('quantity', 18, 3);
            $table->string('reason', 300);
            $table->string('photo_object_id', 64)->nullable();
            $table->char('photo_checksum', 64)->nullable();
            $table->string('photo_media_type', 40)->nullable();
            $table->uuid('recorded_by_account_id');
            $table->timestamp('recorded_at');
            $table->timestamp('saved_on_site_at')->nullable();
            $this->approvals($table);
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->unique(['store_id', 'waste_number'], 'stock_waste_number_uq');
            $table->index(['store_id', 'material_id', 'state'], 'stock_waste_state_ix');
            $table->index(['contract_id', 'item_code', 'material_id'], 'stock_waste_item_ix');
        });
    }

    public function down(): void
    {
        foreach (['stock_waste', 'stock_count_lines', 'stock_counts', 'stock_moves', 'stock_returns', 'stock_settings'] as $table) {
            Schema::dropIfExists($table);
        }
    }

    private function approvals(Blueprint $table): void
    {
        $table->boolean('needs_manager')->default(false);
        $table->boolean('needs_director')->default(false);
        $table->uuid('manager_approved_by_account_id')->nullable();
        $table->timestamp('manager_approved_at')->nullable();
        $table->uuid('director_approved_by_account_id')->nullable();
        $table->timestamp('director_approved_at')->nullable();
        $table->uuid('closed_by_account_id')->nullable();
        $table->timestamp('closed_at')->nullable();
        $table->string('closed_reason', 300)->nullable();
    }
};
