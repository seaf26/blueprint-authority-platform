<?php

namespace App\Modules\Tender\Events;

use Illuminate\Broadcasting\PrivateChannel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;

/**
 * Instant tender questions (owner request 19 Dec 2026), built like the instant team chat: tells the open documents pages
 * that a question was asked or answered, so they fetch the list at once. It carries no text. Each bidder account has its
 * own channel, so one bidder never learns when another asks; the project director's pages share one "answerers" channel.
 */
final readonly class TenderClarificationActivity implements ShouldBroadcastNow
{
    public const ANSWERERS = 'answerers';

    public function __construct(public string $tenderId, public string $audience) {}

    public static function channelName(string $tenderId, string $audience): string
    {
        return 'tender-clarifications.'.$tenderId.'.'.$audience;
    }

    /** @return list<PrivateChannel> */
    public function broadcastOn(): array
    {
        return [new PrivateChannel(self::channelName($this->tenderId, $this->audience))];
    }

    public function broadcastAs(): string
    {
        return 'activity';
    }

    /** @return array{kind:string} */
    public function broadcastWith(): array
    {
        return ['kind' => 'message'];
    }
}
