<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('identity_bff_authorization_transactions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->char('opaque_handle_hash', 64)->unique('identity_bff_auth_opaque_handle_unique');
            $table->char('state_hash', 64);
            $table->text('verifier_encrypted');
            $table->timestampTz('expires_at');
            $table->timestamps();
            $table->index('expires_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('identity_bff_authorization_transactions');
    }
};
