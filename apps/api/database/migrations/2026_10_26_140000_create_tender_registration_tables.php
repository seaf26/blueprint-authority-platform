<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_registrations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('representative_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->enum('state', ['registered']);
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();

            $table->unique(['tender_package_id', 'company_id'], 'tender_registration_per_company');
            $table->index(['project_id', 'company_id', 'state'], 'tender_registration_scope_idx');
        });

        Schema::create('tender_registration_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('registration_id')->constrained('tender_registrations')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_registration_commands');
        Schema::dropIfExists('tender_registrations');
    }
};
