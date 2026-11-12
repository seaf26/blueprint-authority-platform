<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_attempts', function (Blueprint $table): void {
            $table->uuid('requirements_version_id')->nullable()->after('package_business_version');
        });
        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->uuid('requirements_version_id')->nullable()->after('criteria_version');
        });
    }

    public function down(): void
    {
        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->dropColumn('requirements_version_id');
        });
        Schema::table('tender_prequalification_attempts', function (Blueprint $table): void {
            $table->dropColumn('requirements_version_id');
        });
    }
};
