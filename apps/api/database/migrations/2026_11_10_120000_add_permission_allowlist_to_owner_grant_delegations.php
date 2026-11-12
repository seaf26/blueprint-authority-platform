<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('owner_grant_delegations', function (Blueprint $table): void {
            $table->json('permission_ids')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('owner_grant_delegations', function (Blueprint $table): void {
            $table->dropColumn('permission_ids');
        });
    }
};
