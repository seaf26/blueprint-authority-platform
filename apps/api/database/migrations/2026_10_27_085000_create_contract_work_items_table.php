<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_work_items', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->uuid('source_file_version_id');
            $table->string('source_locator', 255);
            $table->string('item_code', 128);
            $table->string('description', 500);
            $table->string('discipline', 32);
            $table->string('unit', 32)->nullable();
            $table->string('location', 255)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();

            $table->unique(['contract_id', 'contract_business_version', 'item_code'], 'cwiv_code_uq');
            $table->index(['project_id', 'contract_id', 'discipline'], 'contract_work_item_scope_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_work_items');
    }
};
