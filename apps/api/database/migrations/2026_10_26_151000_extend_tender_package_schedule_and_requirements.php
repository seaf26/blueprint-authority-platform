<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->timestampTz('bid_deadline')->nullable();
            $table->timestampTz('opening_at')->nullable();
            $table->boolean('bid_bond_required')->default(false);
            $table->text('bid_bond_requirement_text')->nullable();
            $table->json('required_evidence_kinds')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tender_prequalification_configurations', function (Blueprint $table): void {
            $table->dropColumn([
                'bid_deadline', 'opening_at', 'bid_bond_required',
                'bid_bond_requirement_text', 'required_evidence_kinds',
            ]);
        });
    }
};
