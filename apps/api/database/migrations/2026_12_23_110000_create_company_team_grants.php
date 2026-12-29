<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 369 part 2: which access a company's team gave by itself, so only that access is taken back when the team changes. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_team_grants', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('company_id');
            $table->uuid('customer_account_id');
            $table->string('role_id', 80);
            $table->string('scope_key', 60);
            $table->uuid('scoped_access_grant_id');
            $table->timestamps();
            $table->unique(['company_id', 'customer_account_id', 'role_id', 'scope_key'], 'company_team_grants_one_per_place');
            $table->foreign('company_id')->references('id')->on('companies')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('company_team_grants');
    }
};
