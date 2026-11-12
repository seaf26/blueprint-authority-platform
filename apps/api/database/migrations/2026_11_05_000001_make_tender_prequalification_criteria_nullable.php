<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->uuid('criteria_id')->nullable()->change();
            $table->unsignedInteger('criteria_version')->nullable()->change();
        });
    }

    public function down(): void
    {
        $hasPassFailDecision = DB::table('tender_prequalification_decisions')
            ->whereNull('criteria_id')
            ->orWhereNull('criteria_version')
            ->exists();

        if ($hasPassFailDecision) {
            throw new RuntimeException('Cannot require legacy criteria fields while Pass/Fail decision history contains null criteria values.');
        }

        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->uuid('criteria_id')->nullable(false)->change();
            $table->unsignedInteger('criteria_version')->nullable(false)->change();
        });
    }
};
