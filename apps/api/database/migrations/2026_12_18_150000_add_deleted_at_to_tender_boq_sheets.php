<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner request 18 Dec 2026: a BOQ sheet can be deleted and brought back. Deleting only hides it (Recently deleted);
 * a tender that already took its BOQ file keeps working, because pricing and comparison find the sheet by that file.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tender_boq_sheets', function (Blueprint $table): void {
            $table->timestamp('deleted_at')->nullable();
            $table->uuid('deleted_by_account_id')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('tender_boq_sheets', function (Blueprint $table): void {
            $table->dropColumn(['deleted_at', 'deleted_by_account_id']);
        });
    }
};
