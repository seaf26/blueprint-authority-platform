<?php

namespace App\Modules\Design\Repositories\Contracts;

interface DesignDecisionRepository
{
    /** @return list<array<string,mixed>> */
    public function pendingCeoDecisionRevisions(string $projectId): array;

    /** @return array<string,mixed>|null */
    public function revisionForProject(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array;

    /** @return array<string,mixed>|null */
    public function submissionForRevision(string $projectId, string $drawingId, string $revisionId, bool $forUpdate = false): ?array;

    public function hasOpenMajorComments(string $drawingId): bool;

    /** @return array{fingerprint:string,actor_id:string,result:array<string,mixed>}|null */
    public function signoffCommand(string $commandId): ?array;

    public function signoffExists(string $revisionId): bool;

    /** @return array{signed_by_customer_account_id:string,source_business_version:int}|null */
    public function signoffForRevision(string $revisionId): ?array;

    /** @return array{fingerprint:string,actor_id:string,result:array<string,mixed>}|null */
    public function ceoDecisionCommand(string $commandId): ?array;

    public function ceoDecisionExists(string $revisionId): bool;

    /** @return array<string,mixed>|null */
    public function ceoDecisionNoticeSource(string $projectId, string $revisionId): ?array;

    /** @param list<string> $revisionIds
     * @return array<string,array{technical_signoff:array<string,mixed>|null,ceo_decision:array<string,mixed>|null}>
     */
    public function decisionHistoriesForRevisions(string $projectId, string $drawingId, array $revisionIds): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordSignoff(array $facts): array;

    /** @param array<string,mixed> $facts
     * @return array<string,mixed>
     */
    public function recordCeoDecision(array $facts): array;
}
