<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->json('context')->nullable();
            $table->json('restrictions')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->dropColumn(['context', 'restrictions']);
        });
    }
};
