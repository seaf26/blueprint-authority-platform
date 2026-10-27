<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_project_disciplines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->foreignUuid('lead_customer_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->enum('state', ['draft', 'frozen'])->default('draft');
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('configured_at')->nullable();
            $table->timestamps();

            $table->unique(['project_id', 'discipline'], 'design_project_discipline_unique');
            $table->index(['project_id', 'state'], 'design_project_discipline_state_lookup');
        });

        Schema::create('design_discipline_lead_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->char('command_fingerprint', 64);
            $table->foreignUuid('record_id')->constrained('design_project_disciplines')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->foreignUuid('lead_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->enum('state', ['draft', 'frozen']);
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->timestampTz('created_at');

            $table->index(['project_id', 'discipline', 'created_at'], 'design_lead_command_history_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_discipline_lead_commands');
        Schema::dropIfExists('design_project_disciplines');
    }
};
