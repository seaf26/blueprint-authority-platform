<?php

namespace App\Modules\Site\Repositories\Contracts;

use Illuminate\Support\Carbon;

interface SiteInspectionRepository
{
    /** @return list<object> */
    public function openForContract(string $projectId, string $contractId): array;

    /** @return list<object> Open current-state candidates from all Site Contracts in one Project. */
    public function openForProject(string $projectId): array;

    /** @return list<object> */
    public function submittedByAccountForContract(string $projectId, string $contractId, string $customerAccountId): array;

    public function coordinationDecisionForCommand(string $commandId): ?object;

    /** @return list<object> Immutable project coordination decisions, oldest first. */
    public function coordinationDecisionsForProject(string $projectId): array;

    /** @param array<string,mixed> $decision */
    public function createCoordinationDecision(array $decision): void;

    public function claimForCommand(string $commandId): ?object;

    public function claimForRequest(string $inspectionRequestId): ?object;

    public function reassignmentForCommand(string $commandId): ?object;

    public function reassignmentEventForCommandForUpdate(string $commandId, string $inspectionId): ?object;

    public function inspectionForUpdate(string $inspectionId): ?object;

    /** Read projection source only; callers must establish scope before exposing it. */
    public function inspection(string $inspectionId): ?object;

    public function gradeCDecisionForInspection(string $inspectionId): ?object;

    public function gradeCDecision(string $decisionId): ?object;

    public function gradeDDecisionForInspection(string $inspectionId): ?object;

    public function gradeABDecisionForInspection(string $inspectionId): ?object;

    public function gradeABDecision(string $decisionId): ?object;

    /** Immutable Site event emitted with one Grade C/D decision. */
    public function gradeDecisionOutboxMessage(string $decisionId): ?object;

    public function acceptedQuantityForInspection(string $inspectionId): ?object;

    public function ncrForInspection(string $inspectionId): ?object;

    public function activeGradeDRedoExistsForNcr(string $ncrId): bool;

    /** @return list<object> */
    public function correctionEvidenceForInspection(string $inspectionId, int $businessVersion): array;

    public function contractorDrawing(string $drawingId): ?object;

    public function submissionCommandForUpdate(string $commandId): ?object;

    public function verifiedOutageCommandForUpdate(string $commandId): ?object;

    public function verifiedOutageForUpdate(string $outageId): ?object;

    /** @return list<object> */
    public function verifiedOutagesForContract(string $projectId, string $contractId, int $contractBusinessVersion): array;

    public function gradeCCommandForUpdate(string $commandId): ?object;

    public function gradeDCommandForUpdate(string $commandId): ?object;

    public function gradeABCommandForUpdate(string $commandId): ?object;

    public function gradeDisputeCommandForUpdate(string $commandId): ?object;

    /** @return list<object> */
    public function gradeDisputesForInspection(string $projectId, string $contractId, string $inspectionId, string $companyId): array;

    public function correctionResubmissionCommandForUpdate(string $commandId): ?object;

    public function gradeCDecisionForCorrection(string $inspectionRequestId): ?object;

    public function inspectionExists(string $inspectionId): bool;

    /** Returns the next Contract-scoped number; callers must hold that Contract's row lock in the same transaction. */
    public function nextInspectionNumberForContract(string $contractId): int;

    /** @param array<string,mixed> $inspection */
    public function createInspection(array $inspection): void;

    /** @param array<string,mixed> $receipt */
    public function createSubmissionCommand(array $receipt): void;

    /** @param array<string,mixed> $outage */
    public function createVerifiedOutage(array $outage): void;

    /** @param array<string,mixed> $receipt */
    public function createVerifiedOutageCommand(array $receipt): void;

    /** @param array<string,mixed> $decision */
    public function createGradeCDecision(array $decision): void;

    /** @param array<string,mixed> $receipt */
    public function createGradeCCommand(array $receipt): void;

    /** @param array<string,mixed> $decision */
    public function createGradeDDecision(array $decision): void;

    /** @param array<string,mixed> $decision */
    public function createGradeABDecision(array $decision): void;

    /** @param array<string,mixed> $quantity */
    public function createAcceptedQuantity(array $quantity): void;

    /** @param array<string,mixed> $ncr */
    public function createNcr(array $ncr): void;

    /** @param array<string,mixed> $receipt */
    public function createGradeDCommand(array $receipt): void;

    /** @param array<string,mixed> $receipt */
    public function createGradeABCommand(array $receipt): void;

    /** @param array<string,mixed> $dispute */
    public function createGradeDispute(array $dispute): void;

    /** @param array<string,mixed> $receipt */
    public function createGradeDisputeCommand(array $receipt): void;

    public function acceptedQuantityTotalForWorkItem(string $contractId, int $contractBusinessVersion, string $workItemId): string;

    public function remainingAcceptedQuantityForWorkItem(string $contractId, int $contractBusinessVersion, string $workItemId, string $contractedQuantity): string;

    public function quantityFitsContractTotal(string $contractId, int $contractBusinessVersion, string $workItemId, string $contractedQuantity, string $requestedQuantity): bool;

    /** @param array<string,mixed> $evidence */
    public function createCorrectionEvidence(array $evidence): void;

    /** @param array<string,mixed> $receipt */
    public function createCorrectionResubmissionCommand(array $receipt): void;

    /** @param array<string,mixed> $claim */
    public function createClaim(array $claim): void;

    /** @param array<string,mixed> $reassignment */
    public function createReassignment(array $reassignment): void;

    public function updateClaimAssignee(object $claim, string $accountId, string $companyId, string $appointmentId, int $nextVersion, Carbon $at): bool;

    public function updateInspectionAssignment(object $inspection, Carbon $at): bool;

    public function markClaimed(object $inspection, Carbon $at): bool;

    public function markCorrectionRequired(object $inspection, Carbon $at): bool;

    public function markRejected(object $inspection, Carbon $at): bool;

    public function markAccepted(object $inspection, Carbon $at): bool;

    public function markCorrectionResubmitted(object $inspection, Carbon $at): bool;

    /** @param array<string,mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string,mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
