<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 358 part 2: a bidder's private rates for the tender's BOQ sheet, one draft per company and tender, rates encrypted at rest. Only the
 * bidder's own company reads it. On "seal" the priced sheet goes into the encrypted financial envelope, as today.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_boq_price_drafts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id');
            $table->uuid('company_id');
            $table->uuid('sheet_id');
            $table->longText('rates_encrypted');
            $table->unsignedInteger('record_version');
            $table->uuid('sealed_financial_envelope_id')->nullable();
            $table->timestamp('sealed_at')->nullable();
            $table->uuid('updated_by_account_id');
            $table->timestamps();
            $table->unique(['tender_package_id', 'company_id'], 'tender_bid_boq_price_draft_per_company');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_bid_boq_price_drafts');
    }
};
