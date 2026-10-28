<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_dependencies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('upstream_discipline', 32);
            $table->string('blocked_discipline', 32);
            $table->string('reason', 2000);
            $table->foreignUuid('responsible_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('status', 16);
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('recorded_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('recorded_at');
            $table->timestamps();

            $table->index(['project_id', 'status', 'created_at'], 'design_dependency_project_status_lookup');
        });

        Schema::create('design_dependency_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('dependency_id')->constrained('design_dependencies')->restrictOnDelete();
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_dependency_commands');
        Schema::dropIfExists('design_dependencies');
    }
};
