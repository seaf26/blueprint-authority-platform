<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // An invitation reserves a seat in one company. The customer account, login user
        // and capabilities are created only when the invitee accepts and sets a password.
        Schema::create('company_user_invitations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->string('email', 255);
            $table->string('account_label');
            $table->json('capabilities');
            $table->char('token_hash', 64)->unique();
            $table->string('status', 16);
            $table->uuid('invited_by_customer_account_id')->nullable();
            $table->timestampTz('expires_at');
            $table->timestampTz('accepted_at')->nullable();
            $table->uuid('accepted_customer_account_id')->nullable();
            $table->timestampTz('revoked_at')->nullable();
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'status']);
            $table->index(['email', 'status']);
        });

        Schema::create('identity_onboarding_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->uuid('actor_customer_account_id')->nullable();
            $table->uuid('company_id');
            $table->uuid('invitation_id')->nullable();
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestamps();
            $table->index(['company_id', 'occurred_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('identity_onboarding_audits');
        Schema::dropIfExists('company_user_invitations');
    }
};
