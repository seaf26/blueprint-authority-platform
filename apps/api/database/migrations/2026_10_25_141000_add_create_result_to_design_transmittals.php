<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_transmittals', function (Blueprint $table): void {
            $table->json('create_command_result')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('design_transmittals', function (Blueprint $table): void {
            $table->dropColumn('create_command_result');
        });
    }
};
