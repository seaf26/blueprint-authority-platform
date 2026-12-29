<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 369: each company keeps who does each job (its team), one team per company type it has. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_team_structures', function (Blueprint $table): void {
            $table->uuid('company_id');
            $table->string('company_type', 20);
            $table->string('team_size', 1);
            $table->json('assignments');
            $table->unsignedInteger('record_version')->default(1);
            $table->uuid('updated_by_customer_account_id')->nullable();
            $table->timestamps();
            $table->primary(['company_id', 'company_type']);
            $table->foreign('company_id')->references('id')->on('companies')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_team_structures');
    }
};
