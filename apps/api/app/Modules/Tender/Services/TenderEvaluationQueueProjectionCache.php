<?php

namespace App\Modules\Tender\Services;

use Illuminate\Support\Facades\Cache;
use Throwable;

/** Short-lived candidate-attempt projection for an authorized Tender evaluator. */
final readonly class TenderEvaluationQueueProjectionCache
{
    private const TTL_SECONDS = 30;

    /** @return list<string>|null */
    public function get(string $accountId, string $companyId, string $projectId, string $tenderId, int $packageVersion, string $grantFingerprint): ?array
    {
        try {
            $ids = Cache::store('redis')->tags([$this->tenderTag($tenderId)])
                ->get($this->key($accountId, $companyId, $projectId, $tenderId, $packageVersion, $grantFingerprint));
        } catch (Throwable) {
            return null;
        }

        return is_array($ids) && array_is_list($ids) && array_reduce($ids, static fn (bool $valid, mixed $id): bool => $valid && is_string($id), true)
            ? $ids
            : null;
    }

    /** @param list<string> $attemptIds */
    public function put(string $accountId, string $companyId, string $projectId, string $tenderId, int $packageVersion, string $grantFingerprint, array $attemptIds): void
    {
        try {
            Cache::store('redis')->tags([$this->tenderTag($tenderId)])
                ->put($this->key($accountId, $companyId, $projectId, $tenderId, $packageVersion, $grantFingerprint), array_values(array_unique($attemptIds)), now()->addSeconds(self::TTL_SECONDS));
        } catch (Throwable) {
            // Redis is an optimization; the MySQL query remains authoritative.
        }
    }

    public function invalidateTender(string $tenderId): void
    {
        try {
            Cache::store('redis')->tags([$this->tenderTag($tenderId)])->flush();
        } catch (Throwable) {
            // The bounded TTL limits stale candidate lists when Redis is unavailable.
        }
    }

    private function key(string $accountId, string $companyId, string $projectId, string $tenderId, int $packageVersion, string $grantFingerprint): string
    {
        return 'tender-evaluation-queue:company:'.$companyId.':project:'.$projectId.':tender:'.$tenderId.':account:'.$accountId.':package-version:'.$packageVersion.':grant:'.$grantFingerprint;
    }

    private function tenderTag(string $tenderId): string
    {
        return 'tender-evaluation-queue:tender:'.$tenderId;
    }
}
