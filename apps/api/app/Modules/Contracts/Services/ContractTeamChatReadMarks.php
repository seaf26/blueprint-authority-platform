<?php

namespace App\Modules\Contracts\Services;

use Illuminate\Support\Facades\DB;

/**
 * Owner request 16 Dec 2026: an unread count next to Team chat in the menu. Each person has one read mark per contract
 * chat: the posting time of the newest message they have had on screen. Only their own count uses it; nobody is shown
 * who has read what. Kept apart from ContractTeamChat, whose messages stay append only.
 */
final readonly class ContractTeamChatReadMarks
{
    /** Messages from other people posted after this person's mark; before their first visit, every one from others. */
    public function unreadCount(string $contractId, string $accountId): int
    {
        $lastRead = DB::table('contract_team_chat_reads')
            ->where('contract_id', $contractId)->where('customer_account_id', $accountId)->value('last_read_at');

        return DB::table('contract_team_chat_messages')
            ->where('contract_id', $contractId)
            ->where('author_customer_account_id', '!=', $accountId)
            ->when($lastRead !== null, fn ($query) => $query->where('posted_at', '>', $lastRead))
            ->count();
    }

    /** Moves the person's mark forward to a message's posting time; it never moves back. */
    public function markSeenUpTo(string $contractId, string $accountId, mixed $postedAt): void
    {
        $now = now();
        DB::table('contract_team_chat_reads')->insertOrIgnore([
            'contract_id' => $contractId, 'customer_account_id' => $accountId, 'last_read_at' => $postedAt, 'updated_at' => $now,
        ]);
        DB::table('contract_team_chat_reads')
            ->where('contract_id', $contractId)->where('customer_account_id', $accountId)
            ->where('last_read_at', '<', $postedAt)
            ->update(['last_read_at' => $postedAt, 'updated_at' => $now]);
    }
}
