<?php

namespace App\Modules\CompanySubscriptions\Services;

use Illuminate\Support\Facades\Cache;
use Throwable;

/** Company-scoped disposable billing read projection. Never use it for authorization. */
final readonly class CompanySubscriptionReadProjectionCache
{
    private const TTL_SECONDS = 30;

    /** @param list<string> $capabilities
     * @return array<string,mixed>|null
     */
    public function get(string $accountId, string $companyId, int $accountVersion, string $sourceVersion, array $capabilities): ?array
    {
        try {
            $projection = Cache::store('redis')
                ->tags([$this->companyTag($companyId)])
                ->get($this->key($accountId, $companyId, $accountVersion, $sourceVersion, $capabilities));
        } catch (Throwable) {
            return null;
        }

        return is_array($projection) && is_array($projection['accepted_plan'] ?? null)
            && (array_key_exists('current_period', $projection)
                && ($projection['current_period'] === null || is_array($projection['current_period'])))
            ? $projection
            : null;
    }

    /** @param list<string> $capabilities
     * @param  array<string,mixed>  $projection
     */
    public function put(string $accountId, string $companyId, int $accountVersion, string $sourceVersion, array $capabilities, array $projection): void
    {
        try {
            Cache::store('redis')
                ->tags([$this->companyTag($companyId)])
                ->put($this->key($accountId, $companyId, $accountVersion, $sourceVersion, $capabilities), $projection, now()->addSeconds(self::TTL_SECONDS));
        } catch (Throwable) {
            // Redis is an optimization; the MySQL read remains authoritative.
        }
    }

    public function invalidateCompany(string $companyId): void
    {
        try {
            Cache::store('redis')->tags([$this->companyTag($companyId)])->flush();
        } catch (Throwable) {
            // The bounded TTL limits stale read projections when Redis is unavailable.
        }
    }

    /** @param list<string> $capabilities */
    private function key(string $accountId, string $companyId, int $accountVersion, string $sourceVersion, array $capabilities): string
    {
        sort($capabilities);
        $authorityFingerprint = hash('sha256', json_encode($capabilities, JSON_THROW_ON_ERROR));

        return 'company-subscriptions:read:company:'.$companyId.':account:'.$accountId.':version:'.$accountVersion.':source:'.hash('sha256', $sourceVersion).':authority:'.$authorityFingerprint;
    }

    private function companyTag(string $companyId): string
    {
        return 'company-subscriptions:company:'.$companyId;
    }
}
