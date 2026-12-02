<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignViewerDerivativeRepository
{
    public function findById(string $id): ?object;

    public function findForFile(string $fileVersionId, string $checksumSha256): ?object;

    /**
     * Inserts a pending row once per FileVersion + checksum. Returns false when another request already
     * created it, so concurrent first opens start exactly one conversion.
     *
     * @param  array<string, mixed>  $row
     */
    public function createPending(array $row): bool;

    /** Moves a failed row back to pending. Returns false if it was no longer failed (another retry won). */
    public function resetFailedToPending(string $id): bool;

    public function markTranslating(string $id, string $autodeskUrn): void;

    public function markReady(string $id): void;

    public function markFailed(string $id, string $failureCode): void;
}
