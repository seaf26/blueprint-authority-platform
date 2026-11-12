<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->string('resubmission_rule', 32)
                ->default('after_fail_until_deadline')
                ->after('resubmission_deadline');
        });
    }

    public function down(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->dropColumn('resubmission_rule');
        });
    }
};
