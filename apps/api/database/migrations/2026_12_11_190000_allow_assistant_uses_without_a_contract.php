<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 354: the pre-qualification summary is used during the tender, before any contract exists.
        Schema::table('site_assistant_uses', function (Blueprint $table): void {
            $table->uuid('contract_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        // Rows without a contract cannot be made valid again, so the column stays nullable.
    }
};
