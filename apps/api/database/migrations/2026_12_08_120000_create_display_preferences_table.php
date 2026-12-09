<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Each person's dashboard look (colour theme, corners, sidebar colour, font, layout). Owner decision 2026-12-08:
 * saved to the account so it follows the person to any device. Purely cosmetic; no business record depends on it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('display_preferences', function (Blueprint $table): void {
            $table->foreignUuid('customer_account_id')->primary()->constrained('customer_accounts')->restrictOnDelete();
            $table->json('preferences');
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('display_preferences');
    }
};
