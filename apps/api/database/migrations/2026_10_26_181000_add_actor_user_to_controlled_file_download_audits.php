<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('controlled_file_download_audits', function (Blueprint $table): void {
            $table->unsignedBigInteger('actor_user_id')->after('package_business_version')->index();
        });
    }

    public function down(): void
    {
        Schema::table('controlled_file_download_audits', function (Blueprint $table): void {
            $table->dropIndex(['actor_user_id']);
            $table->dropColumn('actor_user_id');
        });
    }
};
