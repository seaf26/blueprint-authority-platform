<?php

namespace App\Modules\Design\Repositories\Contracts;

use App\Modules\Design\Models\DesignTransmittal;

interface DesignTransmittalRepository
{
    /** @return array<string, mixed>|null */
    public function findCommand(string $commandId): ?array;

    /** @param array<string, mixed> $attributes */
    public function create(array $attributes): DesignTransmittal;

    public function findForProject(string $projectId, string $transmittalId): ?DesignTransmittal;

    /** Return a received, issued transmittal only when this reviewer is assigned to it. */
    public function findAssignedReceivedForReviewer(string $projectId, string $transmittalId, string $reviewerAccountId): ?DesignTransmittal;

    public function findForProjectForUpdate(string $projectId, string $transmittalId): ?DesignTransmittal;

    /** @param array<string, mixed> $evidenceRef */
    public function attachCoverLetter(DesignTransmittal $transmittal, string $fileVersionId, array $evidenceRef): bool;

    public function allocateIssueNumber(string $projectId): string;

    public function issue(DesignTransmittal $transmittal, string $issueNumber, string $actorId, string $commandId, string $fingerprint): void;

    /**
     * @param  array{id:string,transmittal_id:string,owner_company_id:string,received_by_customer_account_id:string,source_business_version:int,received_at:\DateTimeInterface|string,status:string,record_version:int}  $receipt
     * @param  list<string>  $reviewerAccountIds
     */
    public function createReceiptAndAssignments(array $receipt, array $reviewerAccountIds, string $assignedByAccountId): void;

    public function hasReceipt(string $transmittalId): bool;

    /** Read the explicitly configured elapsed review duration; null means unset. */
    public function reviewSlaDurationSecondsForProjectForUpdate(string $projectId): ?int;

    public function lockProjectForUpdate(string $projectId): bool;

    /** @return list<array<string,mixed>> */
    public function receiptInbox(string $projectId): array;

    /** @return list<array<string,mixed>> */
    /**
     * @param  list<string>|null  $candidateTransmittalIds
     * @return list<array<string,mixed>>
     */
    public function reviewQueue(string $projectId, string $reviewerAccountId, ?array $candidateTransmittalIds = null): array;

    /** @param array<string, mixed> $result */
    public function saveCommand(string $commandId, string $transmittalId, string $fingerprint, array $result): void;

    /**
     * @param array{
     *   transition:string,
     *   transmittal:DesignTransmittal,
     *   actor_id:string,
     *   company_id:string,
     *   command_id:string,
     *   evidence_refs:list<array<string,mixed>>,
     *   metadata:array<string,mixed>,
     *   role_reference?:string,
     *   scope_company_id?:string,
     *   source_business_version?:int
     * } $facts
     * @return array{event_id:string,notification_event_id?:string}
     */
    public function recordChange(array $facts): array;

    /** @param array{id:string,action:string,actor_customer_account_id:string,company_id:string,project_id:string,record_id:string,metadata:array<string,mixed>,occurred_at:mixed} $audit */
    public function recordEvidenceDeliveryAudit(array $audit): void;
}
