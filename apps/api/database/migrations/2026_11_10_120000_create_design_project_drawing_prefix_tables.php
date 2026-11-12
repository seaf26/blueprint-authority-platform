<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_project_drawing_prefix_locks', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->primary()->constrained('projects')->restrictOnDelete();
            $table->timestamps();
        });
        Schema::create('design_project_drawing_prefixes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->unique()->constrained('projects')->restrictOnDelete();
            $table->string('prefix', 64)->nullable();
            $table->unsignedInteger('settings_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('last_command_id')->nullable()->unique();
            $table->char('last_command_fingerprint', 64)->nullable();
            $table->foreignUuid('configured_by_customer_account_id')->nullable()->constrained('customer_accounts', 'id', 'design_prefix_config_actor_fk')->restrictOnDelete();
            $table->timestampTz('configured_at')->nullable();
            $table->timestamps();
        });
        Schema::create('design_project_drawing_prefix_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('prefix_id')->constrained('design_project_drawing_prefixes')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'design_prefix_command_actor_fk')->restrictOnDelete();
            $table->string('prefix', 64)->nullable();
            $table->unsignedInteger('settings_version');
            $table->unsignedInteger('business_revision');
            $table->json('result');
            $table->timestampTz('created_at');
            $table->index(['project_id', 'created_at'], 'design_drawing_prefix_command_history_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_project_drawing_prefix_commands');
        Schema::dropIfExists('design_project_drawing_prefixes');
        Schema::dropIfExists('design_project_drawing_prefix_locks');
    }
};
