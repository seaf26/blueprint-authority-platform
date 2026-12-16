<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner request 16 Dec 2026: an unread count next to Team chat in the menu. One row per person and contract chat:
 * the posting time of the newest message they have had on screen. Only the person's own count uses it; nobody else
 * is shown who has read what (no read receipts).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contract_team_chat_reads', function (Blueprint $table): void {
            $table->uuid('contract_id');
            $table->uuid('customer_account_id');
            $table->timestampTz('last_read_at', 6);
            $table->timestampTz('updated_at', 6);
            $table->primary(['contract_id', 'customer_account_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contract_team_chat_reads');
    }
};
