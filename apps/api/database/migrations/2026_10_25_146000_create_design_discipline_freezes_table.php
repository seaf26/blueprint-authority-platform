<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_discipline_freezes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('package_id')->constrained('design_project_disciplines')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->unsignedInteger('freeze_business_version');
            $table->json('included_revision_snapshot');
            $table->foreignUuid('frozen_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('frozen_at');
            $table->timestamps();

            $table->unique(['package_id', 'freeze_business_version'], 'design_discipline_freeze_version_unique');
            $table->index(['project_id', 'discipline', 'freeze_business_version'], 'design_discipline_freeze_readiness_lookup');
        });

        Schema::create('design_package_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->foreignUuid('package_id')->constrained('design_project_disciplines')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('command_type', 64);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_package_commands');
        Schema::dropIfExists('design_discipline_freezes');
    }
};
