<?php

namespace App\Modules\Contracts\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/**
 * Instant team chat (owner request 18 Dec 2026): tells the open chat pages of one contract that something changed, so
 * they fetch it at once instead of waiting for their next check. It carries no message text and no names: only whether a
 * message was posted or someone's typing changed. The pages then read the chat through the normal, access-checked API.
 */
final readonly class ContractTeamChatActivity implements ShouldBroadcastNow
{
    public const KINDS = ['message', 'typing'];

    public function __construct(public string $contractId, public string $kind) {}

    public static function channelName(string $contractId): string
    {
        return 'contract-team-chat.'.$contractId;
    }

    /** @return list<PrivateChannel> */
    public function broadcastOn(): array
    {
        return [new PrivateChannel(self::channelName($this->contractId))];
    }

    public function broadcastAs(): string
    {
        return 'activity';
    }

    /** @return array{kind:string} */
    public function broadcastWith(): array
    {
        return ['kind' => $this->kind];
    }
}
