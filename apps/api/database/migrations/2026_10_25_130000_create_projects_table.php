<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('projects', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('label');
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignId('creator_customer_user_id')->constrained('users')->restrictOnDelete();
            // Status codes remain opaque until the project lifecycle contract is settled.
            $table->string('status');
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->unsignedInteger('settings_version');
            $table->string('timezone');
            $table->char('currency', 3);
            $table->json('settings_source_refs');
            $table->timestamps();

            $table->index(['owner_company_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('projects');
    }
};
