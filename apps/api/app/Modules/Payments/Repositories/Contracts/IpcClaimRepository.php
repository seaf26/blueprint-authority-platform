<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcClaimRepository
{
    public function commandForUpdate(string $commandId): ?object;

    public function claimForUpdate(string $claimId): ?object;

    public function qsCommandForUpdate(string $commandId): ?object;

    public function qsDecisionForClaimForUpdate(string $claimId): ?object;

    public function reCommandForUpdate(string $commandId): ?object;

    public function reCertificationForClaimForUpdate(string $claimId): ?object;

    /**
     * @return list<object{claim_id:string,business_version:int,submitted_at:string,submitted_quantity:string,lines:list<object{work_item_id:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>}>
     */
    public function pendingQsClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $excludedSubmitterAccountId): array;

    /** @return list<object{claim_id:string,business_version:int,submitted_at:string,submitted_quantity:string,certified_quantity:string,certified_at:string,lines:list<object{work_item_id:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>}> */
    public function pendingReClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array;

    /** Return the exact decimal quantity submitted across immutable claim lines. */
    public function submittedQuantityForClaim(string $claimId): string;

    public function quantityIsNonNegativeAndAtMost(string $requested, string $limit): bool;

    public function quantityIsLessThan(string $left, string $right): bool;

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

    /** @param array<string, mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string, mixed> $message */
    public function appendOutboxMessage(array $message): void;
}
