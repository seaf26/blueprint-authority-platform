<?php

namespace App\Modules\Payments\Repositories\Contracts;

interface IpcInstallmentLedgerRepository
{
    public function approvedPayableForClaimForUpdate(string $claimId): ?object;

    public function installmentCommandForUpdate(string $commandId): ?object;

    public function installmentForTransferIdForUpdate(string $transferId): ?object;

    public function installmentForUpdate(string $installmentId): ?object;

    public function installmentForEventForUpdate(string $eventId): ?object;

    public function receiptForInstallmentForUpdate(string $installmentId): ?object;

    public function receiptForCommandForUpdate(string $commandId): ?object;

    public function installmentTotalMinorForClaimForUpdate(string $claimId, int $businessVersion): int;

    public function paymentPositionForClaim(string $claimId): ?object;

    /** @param array<string, mixed> $record */
    public function createApprovedPayable(array $record): void;

    /** @param array<string, mixed> $record */
    public function createInstallment(array $record): void;

    /** @param array<string, mixed> $command */
    public function createInstallmentCommand(array $command): void;

    /** @param array<string, mixed> $receipt */
    public function createReceipt(array $receipt): void;

    /** @param array<string, mixed> $audit */
    public function appendAudit(array $audit): void;

    /** @param array<string, mixed> $message */
    public function appendOutboxMessage(array $message): void;

    /** @return list<object> */
    public function installmentsForClaim(string $claimId, int $businessVersion): array;

    /** @return list<object> */
    public function receiptsForClaim(string $claimId, int $businessVersion): array;
}
