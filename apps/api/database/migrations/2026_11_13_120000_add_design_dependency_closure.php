<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_dependencies', function (Blueprint $table): void {
            $table->string('resolution', 2000)->nullable()->after('reason');
            $table->foreignUuid('closed_by_customer_account_id')->nullable()->after('recorded_by_customer_account_id')
                ->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('closed_at')->nullable()->after('recorded_at');
        });
    }

    public function down(): void
    {
        Schema::table('design_dependencies', function (Blueprint $table): void {
            $table->dropForeign(['closed_by_customer_account_id']);
            $table->dropColumn(['resolution', 'closed_by_customer_account_id', 'closed_at']);
        });
    }
};
