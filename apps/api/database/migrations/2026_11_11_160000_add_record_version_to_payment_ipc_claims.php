<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payment_ipc_claims', function (Blueprint $table): void {
            // Nullable preserves the legacy fallback (business_version) without rewriting immutable rows.
            // New claim records snapshot the exact submitted draft revision as record_version.
            $table->unsignedInteger('record_version')->nullable()->after('business_version');
        });
    }

    public function down(): void
    {
        Schema::table('payment_ipc_claims', function (Blueprint $table): void {
            $table->dropColumn('record_version');
        });
    }
};
