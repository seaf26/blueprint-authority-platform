<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 364: a contractor company's private suppliers, buying rules and material requests (parts 1 to 3). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('purchasing_suppliers', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('name', 160);
            $table->string('sells', 300)->nullable();
            $table->string('contact_name', 120)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('email', 255)->nullable();
            $table->unsignedSmallInteger('payment_days')->nullable();
            $table->string('tax_registration_number', 40)->nullable();
            $table->string('notes', 1000)->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['company_id', 'name'], 'purch_supplier_name_uq');
        });

        Schema::create('purchasing_rules', function (Blueprint $table): void {
            $table->foreignUuid('company_id')->primary()->constrained('companies')->restrictOnDelete();
            // Empty means the Director approves every order (owner decision 23 Dec 2026).
            $table->unsignedBigInteger('buyer_limit_minor')->nullable();
            $table->char('currency', 3)->default('EGP');
            $table->unsignedTinyInteger('suppliers_to_ask')->default(3);
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
        });

        Schema::create('purchasing_boq_links', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->string('item_code', 128);
            // The library item may be deleted by its own module later; a link to a missing item counts as no link.
            $table->uuid('rate_item_id');
            $table->uuid('linked_by_customer_account_id');
            $table->timestampsTz();
            $table->unique(['contract_id', 'company_id', 'item_code'], 'purch_boq_link_uq');
        });

        Schema::create('purchasing_material_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedInteger('request_number');
            $table->uuid('contract_work_item_id');
            $table->string('item_code', 128);
            $table->date('needed_by');
            $table->string('place', 200);
            $table->string('note', 1000)->nullable();
            $table->string('over_need_reason', 1000)->nullable();
            $table->boolean('over_need')->default(false);
            $table->string('status', 30);
            $table->unsignedSmallInteger('round')->default(1);
            // Order of sending inside the contract: "asked before" counts only what was sent earlier.
            $table->unsignedInteger('submission_sequence');
            $table->char('payload_sha256', 64);
            $table->uuid('requested_by_customer_account_id');
            $table->timestampTz('saved_on_phone_at')->nullable();
            $table->timestampTz('submitted_at');
            $table->uuid('decided_by_customer_account_id')->nullable();
            $table->timestampTz('decided_at')->nullable();
            $table->string('decision_note', 1000)->nullable();
            $table->unsignedInteger('record_version');
            $table->timestampsTz();
            $table->unique(['contract_id', 'company_id', 'request_number'], 'purch_mr_number_uq');
            $table->index(['contract_id', 'company_id', 'item_code', 'status'], 'purch_mr_item_idx');
        });

        Schema::create('purchasing_material_request_lines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('request_id');
            $table->unsignedTinyInteger('position');
            $table->string('material', 160);
            $table->string('detail', 200)->nullable();
            $table->string('unit', 20);
            $table->decimal('quantity', 18, 3);
            // What the numbers were when the request was sent or decided. Empty need: the need was not known.
            $table->decimal('need', 18, 3)->nullable();
            $table->decimal('asked_before', 18, 3);
            $table->foreign('request_id', 'purch_mr_line_fk')->references('id')->on('purchasing_material_requests')->restrictOnDelete();
            $table->unique(['request_id', 'position'], 'purch_mr_line_uq');
        });

        // Purchasing keeps its own history: the project activity log is readable by the owner company.
        Schema::create('purchasing_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('subject_type', 30);
            $table->uuid('subject_id');
            $table->unsignedInteger('sequence');
            $table->string('action', 40);
            $table->json('details');
            $table->uuid('by_customer_account_id');
            $table->timestampTz('occurred_at');
            $table->unique(['subject_type', 'subject_id', 'sequence'], 'purch_event_uq');
        });
    }

    public function down(): void
    {
        foreach (['purchasing_events', 'purchasing_material_request_lines', 'purchasing_material_requests', 'purchasing_boq_links', 'purchasing_rules', 'purchasing_suppliers'] as $table) {
            Schema::dropIfExists($table);
        }
    }
};
