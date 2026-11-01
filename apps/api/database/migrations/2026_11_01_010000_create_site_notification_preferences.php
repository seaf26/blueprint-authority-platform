<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_notification_preferences', function (Blueprint $table): void {
            $table->uuid('customer_account_id');
            $table->uuid('project_id');
            $table->uuid('contract_id');
            $table->string('category', 24);
            $table->timestampTz('created_at');
            $table->timestampTz('updated_at');
            $table->primary(['customer_account_id', 'contract_id', 'category'], 'site_notification_preferences_primary');
            $table->index(['customer_account_id', 'project_id', 'contract_id'], 'site_notification_preferences_scope_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_notification_preferences');
    }
};
