<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('identity_bff_sessions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->char('opaque_handle_hash', 64)->unique();
            $table->string('access_token_id');
            $table->text('access_token_encrypted');
            $table->text('refresh_token_encrypted');
            $table->timestampTz('access_token_expires_at');
            $table->timestampTz('refresh_token_expires_at')->nullable();
            $table->timestamps();
            $table->index('access_token_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('identity_bff_sessions');
    }
};
