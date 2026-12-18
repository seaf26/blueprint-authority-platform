<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Spec 360 part 2: invite contractors who are not on the platform by email. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->boolean('must_change_password')->default(false);
        });
        Schema::table('tender_access_intents', function (Blueprint $table): void {
            $table->json('outside_invitees')->nullable();
            $table->text('message')->nullable();
        });
        Schema::table('tender_invitations', function (Blueprint $table): void {
            $table->string('invited_email', 255)->nullable();
            $table->boolean('account_created')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('tender_invitations', function (Blueprint $table): void {
            $table->dropColumn(['invited_email', 'account_created']);
        });
        Schema::table('tender_access_intents', function (Blueprint $table): void {
            $table->dropColumn(['outside_invitees', 'message']);
        });
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn('must_change_password');
        });
    }
};
