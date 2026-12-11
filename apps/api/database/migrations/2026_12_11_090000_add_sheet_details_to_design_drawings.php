<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Optional sheet details a designer may record for a drawing (owner decision 10 Dec 2026):
 * sheet size, projection and CAD reference, beside the existing optional scale. All stay empty unless entered.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_drawings', function (Blueprint $table): void {
            $table->string('sheet_size', 32)->nullable()->after('scale');
            $table->string('projection', 16)->nullable()->after('sheet_size');
            $table->string('cad_reference', 128)->nullable()->after('projection');
        });
    }

    public function down(): void
    {
        Schema::table('design_drawings', function (Blueprint $table): void {
            $table->dropColumn(['sheet_size', 'projection', 'cad_reference']);
        });
    }
};
