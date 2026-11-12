<?php

namespace App\Modules\Site\Repositories\Contracts;

use App\Modules\Site\DTOs\SiteContractorDrawingSnapshot;
use Illuminate\Support\Carbon;

interface SiteContractorDrawingRepository
{
    public function drawingForUpdate(string $drawingId): ?SiteContractorDrawingSnapshot;

    public function reviewForUpdate(string $reviewId): ?object;

    public function revisionForParentReviewForUpdate(string $reviewId): ?object;

    public function seriesDrawingForUpdate(string $contractId, string $discipline, string $drawingNumber): ?object;

    /** @return list<object> Only current approved-for-field drawings for the exact contract revision. */
    public function approvedForFieldForContract(string $contractId, int $contractBusinessVersion): array;

    /** @return list<object> Submitted drawings for the exact current Contract revision. */
    public function submittedForReviewForContract(string $contractId, int $contractBusinessVersion): array;

    /** @param list<string> $drawingIds
     * @return list<object> Still-submitted drawings from a cached candidate set, reloaded from MySQL.
     */
    public function submittedForReviewForContractByIds(string $contractId, int $contractBusinessVersion, array $drawingIds): array;

    /** @return list<object> Immutable submitted disputes pinned to a current negative review in this Contract revision. */
    public function submittedDisputesForContract(string $contractId, int $contractBusinessVersion): array;

    /** Return one current immutable dispute source for an exact private evidence delivery. */
    public function submittedDisputeEvidenceSourceForContract(string $contractId, int $contractBusinessVersion, string $disputeId, string $reviewId): ?object;

    /** @return list<object> Unconsumed rejected/revise reviews for one exact Contractor company and Contract revision. */
    public function resubmissionOptionsForContract(string $contractId, int $contractBusinessVersion, string $contractorCompanyId): array;

    /** @return list<object> Immutable negative drawing decisions for one exact Contractor company and Contract revision, including consumed parents. */
    public function negativeReviewHistoryForContract(string $contractId, int $contractBusinessVersion, string $contractorCompanyId): array;

    public function negativeReviewCountForSeries(string $contractId, int $contractBusinessVersion, string $seriesId): int;

    public function reviewNotificationSource(string $reviewId): ?object;

    public function commandForUpdate(string $commandId): ?object;

    public function disputeForReviewForUpdate(string $reviewId): ?object;

    public function disputeCommandForUpdate(string $commandId): ?object;

    /** @param array<string,mixed> $drawing */
    public function createDrawing(array $drawing): void;

    /** @param array<string,mixed> $receipt */
    public function createCommand(array $receipt): void;

    /** @param array<string,mixed> $dispute */
    public function createDispute(array $dispute): void;

    /** @param array<string,mixed> $receipt */
    public function createDisputeCommand(array $receipt): void;

    public function recordReview(SiteContractorDrawingSnapshot $drawing, string $decision, string $reviewerAccountId, string $reason, Carbon $at): bool;

    /** @param array<string,mixed> $review */
    public function createReview(array $review): void;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
