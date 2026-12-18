<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Spec 360 part 1: a tender is either public (every contractor company sees it, as before) or invite-only (only the
 * companies the owner invited see it and may register). The owner saves the choice as an "intent" just before
 * publishing, keyed by the publish command id, so an invite-only tender is never visible to everyone, not even briefly.
 * A tender with no settings row is public. Invitations are never removed; each row says who invited and when.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_access_intents', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('project_id');
            $table->uuid('owner_company_id');
            $table->string('command_id', 128)->unique();
            $table->string('visibility', 16);
            $table->json('company_ids');
            $table->uuid('created_by_account_id');
            $table->uuid('tender_package_id')->nullable();
            $table->timestamps();
        });

        Schema::create('tender_access_settings', function (Blueprint $table): void {
            $table->uuid('tender_package_id')->primary();
            $table->string('visibility', 16);
            $table->uuid('set_by_account_id');
            $table->timestamps();
        });

        Schema::create('tender_invitations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id');
            $table->uuid('company_id');
            $table->uuid('invited_by_account_id');
            $table->timestamp('invited_at');
            $table->unique(['tender_package_id', 'company_id'], 'tender_invitation_per_company');
            $table->index('company_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_invitations');
        Schema::dropIfExists('tender_access_settings');
        Schema::dropIfExists('tender_access_intents');
    }
};
