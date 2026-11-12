<?php

namespace App\Modules\IdentityAccess\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Throwable;

/** A disposable candidate projection; callers must recheck current MySQL grants and records. */
final readonly class PermittedProjectListProjectionCache
{
    private const TTL_SECONDS = 30;

    /** @return array{data:list<array{id:string,label:string,record_version:int}>,page:array{item_count:int,next_cursor:string|null}}|null */
    public function get(string $customerAccountId, string $key): ?array
    {
        try {
            $projection = Cache::store('redis')
                ->tags([$this->accountTag($customerAccountId)])
                ->get($key);
        } catch (Throwable) {
            return null;
        }

        return $this->isProjection($projection) ? $projection : null;
    }

    /** @param array{data:list<array{id:string,label:string,record_version:int}>,page:array{item_count:int,next_cursor:string|null}} $projection */
    public function put(string $customerAccountId, string $key, array $projection): void
    {
        try {
            Cache::store('redis')
                ->tags([$this->accountTag($customerAccountId)])
                ->put($key, $projection, now()->addSeconds(self::TTL_SECONDS));
        } catch (Throwable) {
            // Redis is never required for authorization or a successful MySQL read.
        }
    }

    public function invalidateCustomerAccount(string $customerAccountId): void
    {
        if (DB::transactionLevel() > 0) {
            DB::afterCommit(fn () => $this->flushCustomerAccountProjection($customerAccountId));

            return;
        }

        $this->flushCustomerAccountProjection($customerAccountId);
    }

    private function flushCustomerAccountProjection(string $customerAccountId): void
    {
        try {
            Cache::store('redis')->tags([$this->accountTag($customerAccountId)])->flush();
        } catch (Throwable) {
            // A live grant fingerprint also makes old entries unreachable after a write.
        }
    }

    private function accountTag(string $customerAccountId): string
    {
        return 'identity-permitted-projects:account:'.$customerAccountId;
    }

    private function isProjection(mixed $projection): bool
    {
        if (! is_array($projection) || ! isset($projection['data'], $projection['page'])
            || ! is_array($projection['data']) || ! array_is_list($projection['data'])
            || ! is_array($projection['page']) || ! is_int($projection['page']['item_count'] ?? null)
            || ! array_key_exists('next_cursor', $projection['page'])
            || ($projection['page']['next_cursor'] !== null && ! is_string($projection['page']['next_cursor']))) {
            return false;
        }

        foreach ($projection['data'] as $item) {
            if (! is_array($item) || ! is_string($item['id'] ?? null) || ! is_string($item['label'] ?? null)
                || ! is_int($item['record_version'] ?? null)) {
                return false;
            }
        }

        return count($projection['data']) === $projection['page']['item_count'];
    }
}
