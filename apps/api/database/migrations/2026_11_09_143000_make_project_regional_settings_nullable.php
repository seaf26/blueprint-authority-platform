<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table): void {
            $table->string('timezone')->nullable()->change();
            $table->char('currency', 3)->nullable()->change();
        });
        Schema::table('project_settings_audits', function (Blueprint $table): void {
            $table->string('timezone_before')->nullable();
            $table->string('timezone_after')->nullable();
            $table->char('currency_before', 3)->nullable();
            $table->char('currency_after', 3)->nullable();
        });
    }

    public function down(): void
    {
        if (DB::table('projects')->whereNull('timezone')->orWhereNull('currency')->exists()) {
            throw new RuntimeException('Cannot restore required regional settings while projects have unset values.');
        }
        Schema::table('project_settings_audits', function (Blueprint $table): void {
            $table->dropColumn(['timezone_before', 'timezone_after', 'currency_before', 'currency_after']);
        });
        Schema::table('projects', function (Blueprint $table): void {
            $table->string('timezone')->nullable(false)->change();
            $table->char('currency', 3)->nullable(false)->change();
        });
    }
};
