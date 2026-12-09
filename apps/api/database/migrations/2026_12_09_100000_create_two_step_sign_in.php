<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 349 phase 1: emailed sign-in codes, a person's own opt-in and a company's requirement. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('two_step_enabled')->default(false);
        });
        Schema::table('companies', function (Blueprint $table): void {
            $table->boolean('two_step_required')->default(false);
        });
        Schema::create('two_step_challenges', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedBigInteger('user_id');
            $table->char('code_hash', 64);
            $table->timestampTz('expires_at');
            $table->unsignedTinyInteger('attempts')->default(0);
            $table->timestampTz('verified_at')->nullable();
            $table->timestampTz('consumed_at')->nullable();
            $table->timestampTz('created_at');
            $table->index(['user_id', 'created_at'], 'two_step_user_created_idx');
            $table->foreign('user_id', 'two_step_user_fk')->references('id')->on('users')->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('two_step_challenges');
        Schema::table('companies', function (Blueprint $table): void {
            $table->dropColumn('two_step_required');
        });
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('two_step_enabled');
        });
    }
};
