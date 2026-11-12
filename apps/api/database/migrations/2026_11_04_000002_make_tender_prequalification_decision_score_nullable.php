<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->unsignedInteger('score')->nullable()->change();
        });
    }

    public function down(): void
    {
        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->unsignedInteger('score')->nullable(false)->change();
        });
    }
};
