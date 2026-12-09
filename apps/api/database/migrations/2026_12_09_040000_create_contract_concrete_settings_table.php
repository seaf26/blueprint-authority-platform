<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Per-contract concrete tracking setting (spec 343): how far poured may go over the contract quantity before it is marked. Starts empty. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_concrete_settings', function (Blueprint $table): void {
            $table->uuid('contract_id')->primary();
            $table->uuid('project_id')->index();
            $table->decimal('over_tolerance_percent', 6, 2)->nullable();
            $table->uuid('updated_by_customer_account_id');
            $table->uuid('updated_by_company_id');
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_concrete_settings');
    }
};
