<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_discipline_unfreezes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('package_id')->constrained('design_project_disciplines')->restrictOnDelete();
            $table->foreignUuid('prior_freeze_id')->constrained('design_discipline_freezes')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->unsignedInteger('prior_freeze_business_version');
            $table->foreignUuid('unfrozen_by_customer_account_id')->constrained('customer_accounts', 'id', 'ddu_unfrozen_by_fk')->restrictOnDelete();
            $table->string('role_reference', 64);
            $table->text('reason');
            $table->uuid('command_id')->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('unfrozen_at');
            $table->timestamps();

            $table->index(['project_id', 'package_id', 'prior_freeze_id'], 'design_discipline_unfreeze_history_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_discipline_unfreezes');
    }
};
