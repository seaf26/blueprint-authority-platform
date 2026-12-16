<?php

namespace App\Modules\Contracts\Services;

use Illuminate\Contracts\Cache\LockTimeoutException;
use Illuminate\Support\Facades\Cache;

/**
 * Who is typing in a contract's team chat right now (owner request 16 Dec 2026). Kept only in the cache for a few
 * seconds, never in the database and never with any text: a mark says only that a person is typing. Best effort: if the
 * cache is busy a mark is skipped rather than slowing the chat down.
 */
final readonly class ContractTeamChatTyping
{
    /** How long one mark lasts; the page renews it every few seconds while the person keeps typing. */
    public const SECONDS = 6;

    /** @param array{account_id:string,label:string,company_label:string,side:string} $person */
    public function mark(string $contractId, array $person): void
    {
        $this->change($contractId, function (array $marks) use ($person): array {
            $marks[$person['account_id']] = ['person' => $person, 'until' => $this->now() + self::SECONDS];

            return $marks;
        });
    }

    public function clear(string $contractId, string $accountId): void
    {
        $this->change($contractId, function (array $marks) use ($accountId): array {
            unset($marks[$accountId]);

            return $marks;
        });
    }

    /** @return list<array{account_id:string,label:string,company_label:string,side:string}> everyone typing but the viewer */
    public function others(string $contractId, string $viewerAccountId): array
    {
        $now = $this->now();
        $people = [];
        foreach ($this->current($contractId) as $accountId => $mark) {
            if ($accountId !== $viewerAccountId && $mark['until'] > $now) {
                $people[] = $mark['person'];
            }
        }
        usort($people, static fn (array $a, array $b): int => strcmp($a['label'], $b['label']));

        return $people;
    }

    /** @param callable(array<string,array{person:array{account_id:string,label:string,company_label:string,side:string},until:float}>):array<string,mixed> $change */
    private function change(string $contractId, callable $change): void
    {
        try {
            Cache::lock($this->key($contractId).':lock', 2)->block(1, function () use ($contractId, $change): void {
                $now = $this->now();
                $marks = array_filter($change($this->current($contractId)), static fn (array $mark): bool => $mark['until'] > $now);
                if ($marks === []) {
                    Cache::forget($this->key($contractId));
                } else {
                    Cache::put($this->key($contractId), $marks, self::SECONDS + 2);
                }
            });
        } catch (LockTimeoutException) {
            // Typing marks are a courtesy: skip this one rather than wait.
        }
    }

    /** @return array<string,array{person:array{account_id:string,label:string,company_label:string,side:string},until:float}> */
    private function current(string $contractId): array
    {
        $marks = Cache::get($this->key($contractId));

        return is_array($marks) ? $marks : [];
    }

    /** Seconds, with milliseconds, on the app clock. */
    private function now(): float
    {
        return now()->getPreciseTimestamp(3) / 1000;
    }

    private function key(string $contractId): string
    {
        return 'team-chat-typing:'.$contractId;
    }
}
