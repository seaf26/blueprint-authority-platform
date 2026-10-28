<?php

namespace App\Modules\Site\Services;

use Illuminate\Support\Facades\Cache;
use Throwable;

/** Short-lived candidate-ID projection for the contract-scoped Site review queue. */
final readonly class SiteContractorDrawingReviewQueueProjectionCache
{
    private const TTL_SECONDS = 30;

    /** @return list<string>|null */
    public function get(string $accountId, string $companyId, string $projectId, string $contractId, int $contractBusinessVersion, string $grantFingerprint): ?array
    {
        try {
            $ids = Cache::store('redis')
                ->tags([$this->contractTag($contractId)])
                ->get($this->key($accountId, $companyId, $projectId, $contractId, $contractBusinessVersion, $grantFingerprint));
        } catch (Throwable) {
            return null;
        }

        return $this->isIdList($ids) ? $ids : null;
    }

    /** @param list<string> $ids */
    public function put(string $accountId, string $companyId, string $projectId, string $contractId, int $contractBusinessVersion, string $grantFingerprint, array $ids): void
    {
        if (! $this->isIdList($ids)) {
            return;
        }

        try {
            Cache::store('redis')
                ->tags([$this->contractTag($contractId)])
                ->put($this->key($accountId, $companyId, $projectId, $contractId, $contractBusinessVersion, $grantFingerprint), $ids, now()->addSeconds(self::TTL_SECONDS));
        } catch (Throwable) {
            // Redis is an optimization; the current MySQL queue remains authoritative.
        }
    }

    public function invalidateContract(string $contractId): void
    {
        try {
            Cache::store('redis')->tags([$this->contractTag($contractId)])->flush();
        } catch (Throwable) {
            // The bounded TTL limits stale candidate IDs when Redis is unavailable.
        }
    }

    private function key(string $accountId, string $companyId, string $projectId, string $contractId, int $contractBusinessVersion, string $grantFingerprint): string
    {
        return 'site:contractor-drawing-review:v1:'.hash('sha256', json_encode([
            'account_id' => $accountId,
            'company_id' => $companyId,
            'project_id' => $projectId,
            'contract_id' => $contractId,
            'contract_business_version' => $contractBusinessVersion,
            'grant_fingerprint' => $grantFingerprint,
        ], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
    }

    private function contractTag(string $contractId): string
    {
        return 'site:contractor-drawing-review:contract:'.$contractId;
    }

    private function isIdList(mixed $ids): bool
    {
        if (! is_array($ids) || ! array_is_list($ids)) {
            return false;
        }

        foreach ($ids as $id) {
            if (! is_string($id) || $id === '' || strlen($id) > 64) {
                return false;
            }
        }

        return count($ids) === count(array_unique($ids));
    }
}
