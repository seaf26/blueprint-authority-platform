<?php

namespace App\Modules\Design\Services;

use Illuminate\Support\Facades\Cache;
use Throwable;

/** Short-lived candidate-ID projection for a currently authorized Design reviewer queue. */
final readonly class DesignTransmittalReviewQueueProjectionCache
{
    private const TTL_SECONDS = 30;

    /** @return list<string>|null */
    public function get(string $accountId, string $companyId, string $projectId, int $projectVersion, string $grantFingerprint): ?array
    {
        try {
            $ids = Cache::store('redis')->tags([$this->projectTag($projectId)])
                ->get($this->key($accountId, $companyId, $projectId, $projectVersion, $grantFingerprint));
        } catch (Throwable) {
            return null;
        }

        return is_array($ids) && array_is_list($ids) && array_reduce($ids, static fn (bool $valid, mixed $id): bool => $valid && is_string($id), true)
            ? $ids
            : null;
    }

    /** @param list<string> $transmittalIds */
    public function put(string $accountId, string $companyId, string $projectId, int $projectVersion, string $grantFingerprint, array $transmittalIds): void
    {
        try {
            Cache::store('redis')->tags([$this->projectTag($projectId)])
                ->put($this->key($accountId, $companyId, $projectId, $projectVersion, $grantFingerprint), array_values(array_unique($transmittalIds)), now()->addSeconds(self::TTL_SECONDS));
        } catch (Throwable) {
            // Redis is an optimization; the MySQL query remains authoritative.
        }
    }

    public function invalidateProject(string $projectId): void
    {
        try {
            Cache::store('redis')->tags([$this->projectTag($projectId)])->flush();
        } catch (Throwable) {
            // The bounded TTL limits stale candidate lists if Redis is unavailable.
        }
    }

    private function key(string $accountId, string $companyId, string $projectId, int $projectVersion, string $grantFingerprint): string
    {
        return 'design-transmittal-review:company:'.$companyId.':project:'.$projectId.':account:'.$accountId.':project-version:'.$projectVersion.':grant:'.$grantFingerprint;
    }

    private function projectTag(string $projectId): string
    {
        return 'design-transmittal-review:project:'.$projectId;
    }
}
