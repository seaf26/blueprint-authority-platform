<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 359 part 1: the company rate library becomes a work-items library grouped Category → Subcategory (CSI code)
 * → Item, in Arabic and English. Each company gets its own copy of the Egypt starter set (rows keep a starter_key so a
 * second copy never duplicates). Categories and subcategories are switched off, never deleted.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_work_categories', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('starter_key', 60)->nullable();
            $table->string('csi_code', 20)->nullable();
            $table->string('name_ar', 200)->nullable();
            $table->string('name_en', 200)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id')->nullable();
            $table->uuid('updated_by_account_id')->nullable();
            $table->timestamps();
            $table->unique(['company_id', 'starter_key']);
            $table->index(['company_id', 'sort_order']);
        });

        Schema::create('company_work_subcategories', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('category_id');
            $table->string('starter_key', 60)->nullable();
            $table->string('csi_code', 20)->nullable();
            $table->string('name_ar', 200)->nullable();
            $table->string('name_en', 200)->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id')->nullable();
            $table->uuid('updated_by_account_id')->nullable();
            $table->timestamps();
            $table->unique(['company_id', 'starter_key']);
            $table->index(['category_id', 'sort_order']);
        });

        Schema::table('company_rate_items', function (Blueprint $table): void {
            $table->uuid('subcategory_id')->nullable()->after('company_id');
            $table->string('name_ar', 200)->nullable()->after('description');
            $table->string('name_en', 200)->nullable()->after('name_ar');
            $table->string('description_ar', 300)->nullable()->after('name_en');
            $table->string('description_en', 300)->nullable()->after('description_ar');
            $table->decimal('default_quantity', 14, 3)->nullable()->after('unit');
            $table->boolean('is_active')->default(true)->after('notes');
            $table->index(['company_id', 'subcategory_id']);
        });

        // Existing items: their one description goes to the language it is written in.
        foreach (DB::table('company_rate_items')->get(['id', 'description']) as $row) {
            $arabic = preg_match('/\p{Arabic}/u', (string) $row->description) === 1;
            DB::table('company_rate_items')->where('id', $row->id)->update([
                $arabic ? 'description_ar' : 'description_en' => $row->description,
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('company_rate_items', function (Blueprint $table): void {
            $table->dropIndex(['company_id', 'subcategory_id']);
            $table->dropColumn(['subcategory_id', 'name_ar', 'name_en', 'description_ar', 'description_en', 'default_quantity', 'is_active']);
        });
        Schema::dropIfExists('company_work_subcategories');
        Schema::dropIfExists('company_work_categories');
    }
};
