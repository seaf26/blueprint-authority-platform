<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_project_transmittal_review_slas', function (Blueprint $table): void {
            $table->foreignUuid('project_id')->primary()->constrained('projects')->cascadeOnDelete();
            $table->unsignedInteger('review_duration_seconds')->nullable();
            $table->unsignedInteger('settings_version');
            $table->foreignUuid('configured_by_customer_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->uuid('last_command_id')->nullable()->unique();
            $table->char('last_command_fingerprint', 64)->nullable();
            $table->timestampTz('configured_at')->nullable();
            $table->timestamps();
        });

        Schema::create('design_project_transmittal_review_sla_commands', function (Blueprint $table): void {
            $table->uuid('command_id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::table('design_transmittal_receipts', function (Blueprint $table): void {
            $table->unsignedInteger('review_sla_duration_seconds')->nullable();
            $table->timestampTz('review_due_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_project_transmittal_review_sla_commands');
        Schema::table('design_transmittal_receipts', function (Blueprint $table): void {
            $table->dropColumn(['review_sla_duration_seconds', 'review_due_at']);
        });

        Schema::dropIfExists('design_project_transmittal_review_slas');
    }
};
