<?php

use App\Models\User;
use App\Modules\Contracts\Services\ContractTeamChat;
use App\Modules\Tender\Services\ListTenderClarifications;
use Illuminate\Support\Facades\Broadcast;

// Instant team chat (owner request 18 Dec 2026): only someone who can open the contract right now may listen.
Broadcast::channel('contract-team-chat.{contractId}', function (User $user, string $contractId): bool {
    return app(ContractTeamChat::class)->canOpen($user, $contractId);
});

// Instant tender questions (owner request 19 Dec 2026): a bidder hears only about its own questions.
Broadcast::channel('tender-clarifications.{tenderId}.{audience}', function (User $user, string $tenderId, string $audience): bool {
    return app(ListTenderClarifications::class)->canListen($user, $tenderId, $audience);
});
