<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 352: how many early warnings each daily digest carried. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_digest_deliveries', function (Blueprint $table): void {
            $table->unsignedInteger('warning_items')->default(0)->after('waiting_items');
        });
    }

    public function down(): void
    {
        Schema::table('daily_digest_deliveries', function (Blueprint $table): void {
            $table->dropColumn('warning_items');
        });
    }
};
