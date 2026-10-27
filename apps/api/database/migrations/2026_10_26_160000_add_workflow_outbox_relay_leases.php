<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('outbox_messages', function (Blueprint $table): void {
            $table->timestamp('available_at')->nullable()->index();
            $table->uuid('claim_token')->nullable()->index();
            $table->timestamp('claimed_until')->nullable()->index();
        });
        DB::table('outbox_messages')->whereNull('available_at')->update(['available_at' => now()]);
    }

    public function down(): void
    {
        Schema::table('outbox_messages', function (Blueprint $table): void {
            $table->dropColumn(['available_at', 'claim_token', 'claimed_until']);
        });
    }
};
