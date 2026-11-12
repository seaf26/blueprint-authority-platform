<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payment_ipc_claim_lines', function (Blueprint $table): void {
            $table->unsignedInteger('site_grade_decision_business_version')->nullable()->after('site_grade_decision_id');
            $table->unsignedInteger('site_inspection_business_version')->nullable()->after('site_inspection_request_id');
        });
    }

    public function down(): void
    {
        Schema::table('payment_ipc_claim_lines', function (Blueprint $table): void {
            $table->dropColumn(['site_grade_decision_business_version', 'site_inspection_business_version']);
        });
    }
};
