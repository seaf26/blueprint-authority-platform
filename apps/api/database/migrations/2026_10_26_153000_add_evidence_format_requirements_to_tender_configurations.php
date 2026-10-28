<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->json('required_evidence_formats')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->dropColumn('required_evidence_formats');
        });
    }
};
