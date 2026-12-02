<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner decision 2026-12-02: an evaluation setup may carry an optional minimum technical score (a pass mark, in
 * percent). The platform supplies no default: when it is null no bid is excluded for a low score.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_evaluation_configurations', function (Blueprint $table): void {
            $table->decimal('technical_pass_mark_percentage', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tender_evaluation_configurations', function (Blueprint $table): void {
            $table->dropColumn('technical_pass_mark_percentage');
        });
    }
};
