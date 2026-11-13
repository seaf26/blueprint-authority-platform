<?php

namespace App\Modules\ControlledEvidence\Repositories\Contracts;

use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;

interface FileVersionRepository
{
    /** @return array{command_fingerprint:string,file_version_id:string}|null */
    public function findUploadReceipt(
        string $commandId,
        ScopedFileVersionLookup $scope,
    ): ?array;

    /** Check global idempotency-key uniqueness without returning the owning scope or file identity. */
    public function uploadCommandIdExists(string $commandId): bool;

    public function findByFileVersionId(
        string $fileVersionId,
        ScopedFileVersionLookup $scope,
    ): ?FileVersionMetadata;

    /** Append exact version metadata and its immutable idempotency receipt in the caller's transaction. */
    public function appendUpload(FileVersionMetadata $metadata, string $commandId, string $commandFingerprint): void;

    /** @return array{command_fingerprint:string,file_version_id:string}|null */
    public function findReplacementReceipt(string $commandId, ScopedFileVersionLookup $scope): ?array;

    /** Check global replacement-command uniqueness without returning the owning scope or file identity. */
    public function replacementCommandIdExists(string $commandId): bool;

    /** Resolve one exact replacement result within the caller's current owner and contract scope. */
    public function findReplacementByFileVersionId(
        string $fileVersionId,
        string $originalFileVersionId,
        ScopedFileVersionLookup $scope,
    ): ?FileVersionMetadata;

    /** Append a linked correction version and its immutable idempotency receipt in one transaction. */
    public function appendReplacement(FileVersionMetadata $metadata, string $commandId, string $commandFingerprint): void;

    /** Resolve an original Design revision version only inside the exact project, company and business-record scope. */
    public function findOriginalDesignRevisionVersion(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $revisionId,
        int $businessVersion,
        bool $forUpdate = false,
    ): ?FileVersionMetadata;

    public function findOriginalVersionForOwner(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        ?string $contractId = null,
        bool $forUpdate = false,
    ): ?FileVersionMetadata;

    /** Resolve one immutable original only in the exact owner company and Contract scope. */
    public function findOriginalVersionForExactOwnerScope(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $contractId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
    ): ?FileVersionMetadata;

    /** Resolve an immutable original by its complete project and Contract owner tuple, including uploader/company consistency. */
    public function findOriginalVersionForOwnerScope(
        string $fileVersionId,
        string $projectId,
        string $contractId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
    ): ?FileVersionMetadata;

    /** Resolve an immutable original FileVersion in one exact Project and Contract scope. */
    public function findOriginalVersionForContractScope(string $fileVersionId, string $projectId, string $contractId): ?FileVersionMetadata;

    /** Resolve one original Tender revision file in its exact project, bidder, Tender, owner and evidence-kind scope. */
    public function findOriginalVersionForExactTenderOwner(
        string $fileVersionId,
        string $projectId,
        string $companyId,
        string $tenderId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        string $evidenceKind,
    ): ?FileVersionMetadata;

    /**
     * Resolve one immutable original source only where the current company is in its project scope.
     * This does not deliver bytes or a storage location.
     */
    public function findOriginalVersionForExport(
        string $fileVersionId,
        string $projectId,
        string $companyId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        ?string $contractId,
    ): ?FileVersionMetadata;

    /** Resolve immutable original prequalification versions only for the exact registration and Tender scope. */
    /** @param list<string> $fileVersionIds
     * @return list<FileVersionMetadata>
     */
    public function findOriginalTenderPrequalificationVersions(
        array $fileVersionIds,
        string $projectId,
        string $companyId,
        string $tenderId,
        string $registrationId,
        int $registrationBusinessVersion,
    ): array;

    /** List immutable original versions for one exact Tender registration without returning private storage locators. *
     * @return list<FileVersionMetadata>
     */
    public function listOriginalTenderPrequalificationVersions(
        string $projectId,
        string $companyId,
        string $tenderId,
        string $registrationId,
        int $registrationBusinessVersion,
    ): array;
}
