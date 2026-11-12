<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payment_ipc_claim_qs_line_decisions', function (Blueprint $table): void {
            $table->decimal('measured_quantity', 30, 9)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('payment_ipc_claim_qs_line_decisions', function (Blueprint $table): void {
            $table->dropColumn('measured_quantity');
        });
    }
};
