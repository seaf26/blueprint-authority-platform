<?php

use App\Models\User;
use App\Modules\Contracts\Services\ContractTeamChat;
use Illuminate\Support\Facades\Broadcast;

// Instant team chat (owner request 18 Dec 2026): only someone who can open the contract right now may listen.
Broadcast::channel('contract-team-chat.{contractId}', function (User $user, string $contractId): bool {
    return app(ContractTeamChat::class)->canOpen($user, $contractId);
});
