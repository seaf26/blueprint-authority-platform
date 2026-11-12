<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_notifications', function (Blueprint $table): void {
            $table->string('system_notice_code', 80)->nullable()->after('discipline');
        });
    }

    public function down(): void
    {
        Schema::table('site_notifications', function (Blueprint $table): void {
            $table->dropColumn('system_notice_code');
        });
    }
};
