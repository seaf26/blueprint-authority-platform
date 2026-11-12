<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_notifications', function (Blueprint $table): void {
            $table->string('source_record_type', 80)->nullable()->after('discipline');
            $table->uuid('source_record_id')->nullable()->after('source_record_type');
            $table->unsignedInteger('source_business_version')->nullable()->after('source_record_id');
            $table->index(['source_record_type', 'source_record_id', 'source_business_version'], 'site_notification_source_version_idx');
        });
    }

    public function down(): void
    {
        Schema::table('site_notifications', function (Blueprint $table): void {
            $table->dropIndex('site_notification_source_version_idx');
            $table->dropColumn(['source_record_type', 'source_record_id', 'source_business_version']);
        });
    }
};
