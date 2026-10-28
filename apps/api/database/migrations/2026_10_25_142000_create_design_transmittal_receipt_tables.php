<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('design_transmittal_receipts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('transmittal_id')->unique()->constrained('design_transmittals')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('received_by_customer_account_id')->constrained('customer_accounts', 'id', 'dtr_received_by_fk')->restrictOnDelete();
            $table->unsignedInteger('source_business_version');
            $table->timestampTz('received_at');
            $table->string('status', 24);
            $table->unsignedInteger('record_version');
            $table->timestamps();
        });

        Schema::create('design_transmittal_review_assignments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('transmittal_id')->constrained('design_transmittals')->restrictOnDelete();
            $table->foreignUuid('reviewer_customer_account_id')->constrained('customer_accounts', 'id', 'dtra_reviewer_fk')->restrictOnDelete();
            $table->foreignUuid('assigned_by_customer_account_id')->constrained('customer_accounts', 'id', 'dtra_assigned_by_fk')->restrictOnDelete();
            $table->timestampTz('assigned_at');
            $table->timestamps();
            $table->unique(['transmittal_id', 'reviewer_customer_account_id'], 'design_transmittal_reviewers_unique');
            $table->index(['reviewer_customer_account_id', 'assigned_at'], 'design_transmittal_reviewer_queue_lookup');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('design_transmittal_review_assignments');
        Schema::dropIfExists('design_transmittal_receipts');
    }
};
