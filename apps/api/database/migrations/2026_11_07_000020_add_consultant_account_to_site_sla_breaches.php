<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_consultant_sla_breaches', function (Blueprint $table): void {
            $table->foreignUuid('responsible_customer_account_id')
                ->nullable()
                ->after('responsible_company_id')
                ->constrained('customer_accounts', 'id', 'site_sla_breach_resp_account_fk')
                ->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('site_consultant_sla_breaches', function (Blueprint $table): void {
            $table->dropForeign('site_sla_breach_resp_account_fk');
            $table->dropColumn('responsible_customer_account_id');
        });
    }
};
