<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcClaimRepository
{
    public function commandForUpdate(string $commandId): ?object;

    public function claimForUpdate(string $claimId): ?object;

    public function submitEventForUpdate(string $claimId, string $eventId): ?object;

    public function hasRevisionForClaimForUpdate(string $claimId): bool;

    public function qsCommandForUpdate(string $commandId): ?object;

    public function qsDecisionForClaimForUpdate(string $claimId): ?object;

    /** @return list<object> */
    public function qsLineDecisionsForUpdate(string $decisionId): array;

    public function qsEventForDecisionForUpdate(string $decisionId, string $eventId): ?object;

    public function reCommandForUpdate(string $commandId): ?object;

    public function reCertificationForClaimForUpdate(string $claimId): ?object;

    public function reEventForCertificationForUpdate(string $certificationId, string $eventId): ?object;

    public function reReturnForClaimForUpdate(string $claimId): ?object;

    public function reReturnCommandForUpdate(string $commandId): ?object;

    public function reReturnEventForReturnForUpdate(string $returnId, string $eventId): ?object;

    public function ownerCommandForUpdate(string $commandId): ?object;

    public function ownerInstructionForClaimForUpdate(string $claimId): ?object;

    public function ownerEventForInstructionForUpdate(string $instructionId, string $eventId): ?object;

    public function latestOwnerDisputeForClaimForUpdate(string $claimId): ?object;

    public function ownerDisputeForUpdate(string $disputeId): ?object;

    public function ownerDispute(string $disputeId): ?object;

    public function ownerDisputeCommandForUpdate(string $commandId): ?object;

    public function ownerDisputeResponseForDisputeForUpdate(string $disputeId): ?object;

    public function ownerDisputeEventForRecordForUpdate(string $aggregateType, string $recordId, string $eventId): ?object;

    /** @return list<object> Current unresolved Owner disputes after an optional keyset cursor, including one lookahead row. */
    public function pendingOwnerDisputesForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId, ?string $afterDisputedAt, ?string $afterDisputeId, int $limit): array;

    /** @return list<object> Owner-visible exact-version dispute history for the current Contract. */
    public function ownerDisputesForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $ownerCompanyId): array;

    /** @return list<object> Immutable Contractor claim rows and current review-stage references for the requested page. */
    public function submittedClaimsForContractor(string $contractId, string $projectId, string $companyId, int $offset, int $limit): array;

    /**
     * @param  list<string>  $claimIds
     * @return list<object{claim_id:string,claim_line_id:string,unit:string,claimed_quantity:string,certified_quantity:string,measured_quantity:?string,reduction_reason:?string}>
     */
    public function qsLineDecisionsForContractorHistory(string $contractId, string $projectId, string $companyId, array $claimIds): array;

    /**
     * @return list<object{claim_id:string,business_version:int,submitted_at:string,submitted_quantity:string,lines:list<object{claim_line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,unit:string,submitted_quantity:string,maximum_supported_quantity:string,previously_qs_certified_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>}>
     */
    public function pendingQsClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $excludedSubmitterAccountId): array;

    /** @return list<object{claim_id:string,business_version:int,submitted_at:string,submitted_quantity:string,certified_quantity:string,certified_at:string,lines:list<object{claim_line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>,qs_evidence_file_version_ids:list<string>}>}> */
    public function pendingReClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array;

    /** @return list<object{claim_id:string,business_version:int,submitted_at:string,submitted_quantity:string,certified_quantity:string,qs_certified_at:string,re_certified_at:string,lines:list<object{claim_line_id:string,work_item_id:string,accepted_quantity_id:string,accepted_quantity_business_version:int,accepted_quantity:string,remaining_claimable_quantity:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>,qs_evidence_file_version_ids:list<string>}>}> */
    public function pendingOwnerClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array;

    /** Return the exact decimal quantity submitted across immutable claim lines. */
    public function submittedQuantityForClaim(string $claimId): string;

    public function maximumSupportedQuantityForClaimLine(string $claimId, string $claimLineId): ?string;

    /** @return list<object{id:string,claim_id:string,site_accepted_quantity_id:string,site_quantity_business_version:int,site_grade_decision_id:string,site_grade_decision_business_version:?int,site_inspection_request_id:string,site_inspection_business_version:?int,contract_work_item_id:string,site_grade:string,accepted_quantity:string,claimed_quantity:string,unit:string,condition_snapshot:?string,evidence_refs:string}> */
    public function claimLinesForUpdate(string $claimId): array;

    /** @param array<string,mixed> $lineDecision */
    public function createQsLineDecision(array $lineDecision): void;

    public function claimLineForUpdate(string $claimId, string $lineId): ?object;

    public function quantityDisputeForLineForUpdate(string $claimId, string $lineId): ?object;

    public function quantityDisputeForUpdate(string $disputeId): ?object;

    public function quantityDisputeActionForUpdate(string $disputeId, string $action): ?object;

    public function quantityDisputeCommandForUpdate(string $commandId): ?object;

    /** @param array<string,mixed> $dispute */
    public function createQuantityDispute(array $dispute): void;

    /** @param array<string,mixed> $action */
    public function createQuantityDisputeAction(array $action): void;

    /** @param array<string,mixed> $command */
    public function createQuantityDisputeCommand(array $command): void;

    /** @return list<object> */
    public function ownerEscalatedQuantityDisputes(string $contractId, string $projectId, int $contractBusinessVersion): array;

    /** @return list<object> */
    public function quantityDisputesForActor(string $contractId, string $projectId, int $contractBusinessVersion, string $actorId, string $audience): array;

    /** @return list<object> */
    public function contractorQuantityDisputeOptions(string $contractId, string $projectId, int $contractBusinessVersion, string $actorId): array;

    public function quantityIsNonNegativeAndAtMost(string $requested, string $limit): bool;

    public function quantityIsLessThan(string $left, string $right): bool;

    /** @param list<string> $quantities */
    public function sumQuantities(array $quantities): string;

    /** Return the exact decimal amount already submitted against one immutable Site quantity. */
    public function submittedQuantityForSource(string $acceptedQuantityId, int $businessVersion): string;

    public function remainingQuantityForSource(string $acceptedQuantity, string $alreadySubmitted): string;

    public function quantityFits(string $acceptedQuantity, string $alreadySubmitted, string $requested): bool;

    /** @param array<string, mixed> $claim */
    public function createClaim(array $claim): void;

    /** @param array<string, mixed> $line */
    public function createLine(array $line): void;

    /** @param array<string, mixed> $command */
    public function createCommand(array $command): void;

    /** @param array<string, mixed> $decision */
    public function createQsDecision(array $decision): void;

    /** @param array<string, mixed> $command */
    public function createQsCommand(array $command): void;

    /** @param array<string, mixed> $certification */
    public function createReCertification(array $certification): void;

    /** @param array<string, mixed> $command */
    public function createReCommand(array $command): void;

    /** @param array<string, mixed> $return */
    public function createReReturn(array $return): void;

    /** @param array<string, mixed> $command */
    public function createReReturnCommand(array $command): void;

    /** @param array<string, mixed> $instruction */
    public function createOwnerInstruction(array $instruction): void;

    /** @param array<string, mixed> $command */
    public function createOwnerCommand(array $command): void;

    /** @param array<string,mixed> $dispute */
    public function createOwnerDispute(array $dispute): void;

    /** @param array<string,mixed> $response */
    public function createOwnerDisputeResponse(array $response): void;

    /** @param array<string,mixed> $command */
    public function createOwnerDisputeCommand(array $command): void;

    /** @param array<string, mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string, mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
