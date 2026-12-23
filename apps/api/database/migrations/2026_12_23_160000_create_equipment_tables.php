<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 367 (owner request 2026-12-23): a contractor's private machine list and each machine's papers. Machines are taken
 * off the list, never deleted. Every uploaded paper is its own row, so a renewed paper keeps the old one as history.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('equipment_machines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('code', 40);
            $table->string('name', 120);
            $table->string('ownership', 8); // owned | rented
            $table->string('rented_from', 160)->nullable();
            $table->date('rent_ends_on')->nullable();
            // Null means the company yard.
            $table->foreignUuid('contract_id')->nullable()->constrained('contracts')->restrictOnDelete();
            $table->string('place_note', 160)->nullable();
            $table->string('status', 8); // working | stopped | free
            $table->boolean('on_list')->default(true);
            $table->unsignedInteger('record_version');
            $table->foreignUuid('created_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('updated_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampsTz();
            $table->unique(['company_id', 'code'], 'equipment_machines_code_unique');
            $table->index(['contract_id', 'on_list'], 'equipment_machines_contract_lookup');
        });

        Schema::create('equipment_papers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            // A paper and its renewals share one series.
            $table->uuid('series_id');
            $table->unsignedInteger('version_number');
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('machine_id')->constrained('equipment_machines')->restrictOnDelete();
            $table->string('paper_type', 24);
            $table->string('title', 120)->nullable();
            $table->string('holder_name', 120)->nullable();
            $table->date('valid_until');
            $table->boolean('must_have');
            $table->string('state', 8); // current | replaced | removed
            $table->uuid('object_version_id')->unique();
            $table->char('checksum_sha256', 64);
            $table->string('media_type', 60);
            $table->string('filename', 200);
            // The one contract whose Resident Engineer may see this paper; null until the contractor presses Share.
            $table->foreignUuid('shared_contract_id')->nullable()->constrained('contracts')->restrictOnDelete();
            $table->timestampTz('shared_at')->nullable();
            $table->foreignUuid('shared_by_account_id')->nullable()->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('record_version');
            $table->foreignUuid('created_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('updated_by_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampsTz();
            $table->unique(['series_id', 'version_number'], 'equipment_papers_series_version_unique');
            $table->index(['machine_id', 'state', 'valid_until'], 'equipment_papers_machine_lookup');
            $table->index(['company_id', 'state', 'valid_until'], 'equipment_papers_expiry_lookup');
            $table->index(['shared_contract_id'], 'equipment_papers_shared_lookup');
        });

        // One row per person and day, written before the email is queued, so a day is never sent twice.
        Schema::create('equipment_warning_emails', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->date('local_date');
            $table->string('status', 8); // queued | empty | no-email
            $table->unsignedInteger('papers');
            $table->timestampTz('created_at');
            $table->unique(['customer_account_id', 'local_date'], 'equipment_warning_emails_day_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('equipment_warning_emails');
        Schema::dropIfExists('equipment_papers');
        Schema::dropIfExists('equipment_machines');
    }
};
