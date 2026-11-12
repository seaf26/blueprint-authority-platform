<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_project_concept_gate_locks', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->primary()->constrained('projects')->restrictOnDelete();
            $table->timestamps();
        });

        Schema::create('design_project_concept_gates', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->unique()->constrained('projects')->restrictOnDelete();
            $table->boolean('enabled')->nullable();
            $table->unsignedInteger('settings_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('last_command_id')->nullable()->unique();
            $table->char('last_command_fingerprint', 64)->nullable();
            $table->foreignUuid('configured_by_customer_account_id')->nullable()->constrained('customer_accounts', 'id', 'design_concept_gate_config_actor_fk')->restrictOnDelete();
            $table->timestampTz('configured_at')->nullable();
            $table->timestamps();
        });

        Schema::create('design_project_concept_gate_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('gate_id')->constrained('design_project_concept_gates')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'design_concept_gate_command_actor_fk')->restrictOnDelete();
            $table->boolean('enabled')->nullable();
            $table->unsignedInteger('settings_version');
            $table->unsignedInteger('business_revision');
            $table->json('result');
            $table->timestampTz('created_at');

            $table->index(['project_id', 'created_at'], 'design_concept_gate_command_history_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_project_concept_gate_commands');
        Schema::dropIfExists('design_project_concept_gates');
        Schema::dropIfExists('design_project_concept_gate_locks');
    }
};
