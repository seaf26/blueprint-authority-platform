<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bidder_clarification_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('bidder_company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('package_business_version');
            $table->string('recipient', 254);
            $table->text('content');
            $table->uuid('confirmed_by_customer_account_id');
            $table->foreign('confirmed_by_customer_account_id', 'tbcr_confirmed_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('confirmed_role_reference', 128);
            $table->char('correlation_token', 64)->unique();
            $table->timestampTz('response_deadline')->nullable();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('requested_at');
            $table->timestamps();
            $table->index(['tender_package_id', 'sealed_bid_id'], 'tender_bidder_clarification_bid_idx');
        });

        Schema::create('tender_bidder_clarification_email_replies', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('provider_message_id', 255);
            $table->unique('provider_message_id', 'tbcer_provider_message_unique');
            $table->uuid('request_id')->nullable();
            $table->foreign('request_id', 'tbcer_request_fk')->references('id')->on('tender_bidder_clarification_requests')->restrictOnDelete();
            $table->string('sender', 254);
            $table->string('correlation_token', 256);
            $table->json('payload');
            $table->string('status', 16);
            $table->timestampTz('received_at');
            $table->timestampTz('created_at');
            $table->index(['request_id', 'status'], 'tender_bidder_clarification_reply_idx');
        });

        Schema::create('tender_bidder_clarification_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('request_id')->constrained('tender_bidder_clarification_requests')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('bidder_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('responder_customer_account_id')->constrained('customer_accounts', 'id', 'tbcr_responder_account_fk')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('response_number');
            $table->text('response_text');
            $table->string('command_id', 128);
            $table->char('command_fingerprint', 64);
            $table->timestampTz('submitted_at');
            $table->timestamps();
            $table->unique(['request_id', 'response_number'], 'tbcr_response_number_unique');
            $table->unique(['tender_package_id', 'command_id'], 'tbcr_response_command_unique');
            $table->index(['tender_package_id', 'sealed_bid_id', 'bidder_company_id'], 'tbcr_response_scope_idx');
        });

        Schema::create('tender_bidder_clarification_quarantines', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('email_reply_id')->unique();
            $table->foreign('email_reply_id', 'tbcq_email_reply_fk')->references('id')->on('tender_bidder_clarification_email_replies')->restrictOnDelete();
            $table->string('reason', 32);
            $table->timestampTz('quarantined_at');
            $table->timestampTz('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_bidder_clarification_responses');
        Schema::dropIfExists('tender_bidder_clarification_quarantines');
        Schema::dropIfExists('tender_bidder_clarification_email_replies');
        Schema::dropIfExists('tender_bidder_clarification_requests');
    }
};
