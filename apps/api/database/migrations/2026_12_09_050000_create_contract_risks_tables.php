<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Risk register of a contract (spec 344): one row per risk and a history row for every change. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_risks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->unsignedInteger('risk_number');
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->string('category', 40);
            $table->string('discipline', 40)->nullable();
            $table->unsignedTinyInteger('likelihood');
            $table->unsignedTinyInteger('impact');
            $table->uuid('owner_customer_account_id')->nullable();
            $table->string('response', 20);
            $table->text('actions')->nullable();
            $table->date('review_date')->nullable();
            $table->string('status', 20);
            $table->uuid('raised_by_customer_account_id');
            $table->uuid('raised_by_company_id');
            $table->timestamp('closed_at')->nullable();
            $table->uuid('closed_by_customer_account_id')->nullable();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['contract_id', 'risk_number']);
            $table->index(['contract_id', 'status']);
        });
        Schema::create('contract_risk_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('risk_id')->index();
            $table->uuid('contract_id');
            $table->string('action', 20);
            $table->json('changes');
            $table->uuid('by_customer_account_id');
            $table->uuid('by_company_id');
            $table->timestamp('occurred_at', 6);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_risk_events');
        Schema::dropIfExists('contract_risks');
    }
};
