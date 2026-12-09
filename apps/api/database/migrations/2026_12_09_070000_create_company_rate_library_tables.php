<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 346: each company's private unit-rate library and its price build-ups. Never read across companies. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_rate_items', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->string('code', 40);
            $table->string('description', 300);
            $table->string('unit', 20);
            $table->string('discipline', 20)->nullable();
            $table->string('crew', 160)->nullable();
            $table->decimal('output_per_day', 14, 3)->nullable();
            $table->text('notes')->nullable();
            $table->json('parts');
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->unique(['company_id', 'code']);
        });

        Schema::create('company_price_buildups', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id')->index();
            $table->string('title', 200);
            $table->string('reference', 120)->nullable();
            $table->char('currency', 3);
            $table->decimal('overhead_pct', 5, 2);
            $table->decimal('profit_pct', 5, 2);
            $table->json('lines');
            $table->unsignedInteger('record_version');
            $table->uuid('created_by_account_id');
            $table->uuid('updated_by_account_id');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_price_buildups');
        Schema::dropIfExists('company_rate_items');
    }
};
