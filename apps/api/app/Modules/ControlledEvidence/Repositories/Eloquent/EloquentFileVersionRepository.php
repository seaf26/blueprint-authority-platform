<?php

namespace App\Modules\ControlledEvidence\Repositories\Eloquent;

use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Models\FileVersion;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

final readonly class EloquentFileVersionRepository implements FileVersionRepository
{
    public function findUploadReceipt(
        string $commandId,
        ScopedFileVersionLookup $scope,
    ): ?array {
        $receipt = DB::table('controlled_file_upload_receipts as receipt')
            ->join('controlled_file_versions as version', 'version.file_version_id', '=', 'receipt.file_version_id')
            ->where('receipt.command_id', $commandId)
            ->where('version.project_id', $scope->projectId)
            ->where('version.uploader_actor_id', $scope->uploaderActorId)
            ->where('version.uploader_company_id', $scope->uploaderCompanyId)
            ->where('version.owning_record_type', $scope->owningRecordType)
            ->where('version.owning_record_id', $scope->owningRecordId)
            ->where('version.owning_business_version', $scope->businessVersion)
            ->when($scope->scopeTenderId === null,
                static fn ($query) => $query->whereNull('version.scope_tender_id'),
                static fn ($query) => $query->where('version.scope_tender_id', $scope->scopeTenderId))
            ->when($scope->scopeContractId === null,
                static fn ($query) => $query->whereNull('version.scope_contract_id'),
                static fn ($query) => $query->where('version.scope_contract_id', $scope->scopeContractId))
            ->where('version.lifecycle', 'original')
            ->whereNull('version.replaces_file_version_id')
            ->when($scope->scopeCompanyId === null,
                static fn ($query) => $query->whereNull('version.scope_company_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('version.scope_company_id')->orWhere('version.scope_company_id', $scope->scopeCompanyId);
                }))
            ->select(['receipt.command_fingerprint', 'receipt.file_version_id'])
            ->first();

        return $receipt === null ? null : [
            'command_fingerprint' => $receipt->command_fingerprint,
            'file_version_id' => $receipt->file_version_id,
        ];
    }

    public function uploadCommandIdExists(string $commandId): bool
    {
        return DB::table('controlled_file_upload_receipts')->where('command_id', $commandId)->exists();
    }

    public function findByFileVersionId(
        string $fileVersionId,
        ScopedFileVersionLookup $scope,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $scope->projectId)
            ->where('uploader_actor_id', $scope->uploaderActorId)
            ->where('uploader_company_id', $scope->uploaderCompanyId)
            ->where('owning_record_type', $scope->owningRecordType)
            ->where('owning_record_id', $scope->owningRecordId)
            ->where('owning_business_version', $scope->businessVersion)
            ->when($scope->scopeTenderId === null,
                static fn ($query) => $query->whereNull('scope_tender_id'),
                static fn ($query) => $query->where('scope_tender_id', $scope->scopeTenderId))
            ->when($scope->scopeContractId === null,
                static fn ($query) => $query->whereNull('scope_contract_id'),
                static fn ($query) => $query->where('scope_contract_id', $scope->scopeContractId))
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->when($scope->scopeCompanyId === null,
                static fn ($query) => $query->whereNull('scope_company_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('scope_company_id')->orWhere('scope_company_id', $scope->scopeCompanyId);
                }))
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function appendUpload(FileVersionMetadata $metadata, string $commandId, string $commandFingerprint): void
    {
        $this->append($metadata);

        DB::table('controlled_file_upload_receipts')->insert([
            'command_id' => $commandId,
            'command_fingerprint' => $commandFingerprint,
            'file_version_id' => $metadata->id,
            'created_at' => now(),
        ]);
    }

    public function findReplacementReceipt(string $commandId, ScopedFileVersionLookup $scope): ?array
    {
        $receipt = DB::table('controlled_file_replacement_receipts as receipt')
            ->join('controlled_file_versions as version', 'version.file_version_id', '=', 'receipt.file_version_id')
            ->where('receipt.command_id', $commandId)
            ->where('version.project_id', $scope->projectId)
            ->where('version.uploader_actor_id', $scope->uploaderActorId)
            ->where('version.uploader_company_id', $scope->uploaderCompanyId)
            ->where('version.owning_record_type', $scope->owningRecordType)
            ->where('version.owning_record_id', $scope->owningRecordId)
            ->where('version.owning_business_version', $scope->businessVersion)
            ->where('version.lifecycle', 'replacement')
            ->whereNotNull('version.replaces_file_version_id')
            ->when($scope->scopeCompanyId === null,
                static fn ($query) => $query->whereNull('version.scope_company_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('version.scope_company_id')->orWhere('version.scope_company_id', $scope->scopeCompanyId);
                }))
            ->when($scope->scopeContractId === null,
                static fn ($query) => $query->whereNull('version.scope_contract_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('version.scope_contract_id')->orWhere('version.scope_contract_id', $scope->scopeContractId);
                }))
            ->select(['receipt.command_fingerprint', 'receipt.file_version_id'])
            ->first();

        return $receipt === null ? null : [
            'command_fingerprint' => (string) $receipt->command_fingerprint,
            'file_version_id' => (string) $receipt->file_version_id,
        ];
    }

    public function replacementCommandIdExists(string $commandId): bool
    {
        return DB::table('controlled_file_replacement_receipts')->where('command_id', $commandId)->exists();
    }

    public function findReplacementByFileVersionId(
        string $fileVersionId,
        string $originalFileVersionId,
        ScopedFileVersionLookup $scope,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $scope->projectId)
            ->where('uploader_actor_id', $scope->uploaderActorId)
            ->where('uploader_company_id', $scope->uploaderCompanyId)
            ->where('owning_record_type', $scope->owningRecordType)
            ->where('owning_record_id', $scope->owningRecordId)
            ->where('owning_business_version', $scope->businessVersion)
            ->where('lifecycle', 'replacement')
            ->where('replaces_file_version_id', $originalFileVersionId)
            ->when($scope->scopeCompanyId === null,
                static fn ($query) => $query->whereNull('scope_company_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('scope_company_id')->orWhere('scope_company_id', $scope->scopeCompanyId);
                }))
            ->when($scope->scopeContractId === null,
                static fn ($query) => $query->whereNull('scope_contract_id'),
                static fn ($query) => $query->where(static function ($query) use ($scope): void {
                    $query->whereNull('scope_contract_id')->orWhere('scope_contract_id', $scope->scopeContractId);
                }))
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function appendReplacement(FileVersionMetadata $metadata, string $commandId, string $commandFingerprint): void
    {
        $this->append($metadata);

        DB::table('controlled_file_replacement_receipts')->insert([
            'command_id' => $commandId,
            'command_fingerprint' => $commandFingerprint,
            'file_version_id' => $metadata->id,
            'created_at' => now(),
        ]);
    }

    private function append(FileVersionMetadata $metadata): void
    {
        $scope = $metadata->evidenceRef['scope'];
        $owner = $metadata->evidenceRef['owningBusinessVersion'];

        DB::table('controlled_file_versions')->insert([
            'id' => $metadata->metadataId,
            'file_version_id' => $metadata->id,
            'file_id' => $metadata->fileId,
            'filename' => $metadata->filename,
            'media_type' => $metadata->mediaType,
            'uploader_actor_id' => $metadata->uploaderActorId,
            'uploader_company_id' => $metadata->uploaderCompanyId,
            'server_recorded_at' => $metadata->serverRecordedAt,
            'object_version_id' => $metadata->evidenceRef['objectVersionId'],
            'checksum_sha256' => $metadata->evidenceRef['checksumSha256'],
            'project_id' => $scope['projectId'],
            'scope_company_id' => $scope['companyId'] ?? null,
            'scope_contract_id' => $scope['contractId'] ?? null,
            'scope_tender_id' => $scope['tenderId'] ?? null,
            'owning_record_type' => $owner['recordType'],
            'owning_record_id' => $owner['recordId'],
            'owning_business_version' => $owner['businessVersion'],
            'lifecycle' => $metadata->lifecycle,
            'replaces_file_version_id' => $metadata->replacesFileVersionId,
            'source_design_evidence_ref' => $metadata->sourceDesignEvidenceRef === null
                ? null
                : json_encode($metadata->sourceDesignEvidenceRef, JSON_THROW_ON_ERROR),
            'correction' => $metadata->correction === null
                ? null
                : json_encode($metadata->correction, JSON_THROW_ON_ERROR),
            'evidence_kind' => $metadata->evidenceKind,
            'expires_at' => $metadata->expiresAt,
            'created_at' => CarbonImmutable::parse($metadata->serverRecordedAt),
        ]);
    }

    public function findOriginalDesignRevisionVersion(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $revisionId,
        int $businessVersion,
        bool $forUpdate = false,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $uploaderCompanyId)
            ->where(function ($query) use ($uploaderCompanyId): void {
                $query->whereNull('scope_company_id')
                    ->orWhere('scope_company_id', $uploaderCompanyId);
            })
            ->where('owning_record_type', 'design-drawing-revision')
            ->where('owning_record_id', $revisionId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->when($forUpdate, fn ($query) => $query->lockForUpdate())
            ->first();

        if ($version === null) {
            return null;
        }

        return $this->metadata($version);
    }

    public function findOriginalVersionForOwner(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        ?string $contractId = null,
        bool $forUpdate = false,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $uploaderCompanyId)
            ->where(function ($query) use ($uploaderCompanyId): void {
                $query->whereNull('scope_company_id')
                    ->orWhere('scope_company_id', $uploaderCompanyId);
            })
            ->when($contractId !== null, static function ($query) use ($contractId): void {
                $query->where(static function ($query) use ($contractId): void {
                    $query->whereNull('scope_contract_id')
                        ->orWhere('scope_contract_id', $contractId);
                });
            })
            ->where('owning_record_type', $owningRecordType)
            ->where('owning_record_id', $owningRecordId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->when($forUpdate, static fn ($query) => $query->lockForUpdate())
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalVersionForExactOwnerScope(
        string $fileVersionId,
        string $projectId,
        string $uploaderCompanyId,
        string $contractId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $uploaderCompanyId)
            ->where('scope_company_id', $uploaderCompanyId)
            ->where('scope_contract_id', $contractId)
            ->where('owning_record_type', $owningRecordType)
            ->where('owning_record_id', $owningRecordId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalVersionForOwnerScope(
        string $fileVersionId,
        string $projectId,
        string $contractId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->whereColumn('scope_company_id', 'uploader_company_id')
            ->where('scope_contract_id', $contractId)
            ->whereNull('scope_tender_id')
            ->where('owning_record_type', $owningRecordType)
            ->where('owning_record_id', $owningRecordId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalVersionForContractScope(string $fileVersionId, string $projectId, string $contractId): ?FileVersionMetadata
    {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->whereNull('scope_tender_id')
            ->where('scope_contract_id', $contractId)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalVersionForExactTenderOwner(
        string $fileVersionId,
        string $projectId,
        string $companyId,
        string $tenderId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        string $evidenceKind,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $companyId)
            ->where('scope_company_id', $companyId)
            ->whereNull('scope_contract_id')
            ->where('scope_tender_id', $tenderId)
            ->where('owning_record_type', $owningRecordType)
            ->where('owning_record_id', $owningRecordId)
            ->where('owning_business_version', $businessVersion)
            ->where('evidence_kind', $evidenceKind)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalVersionForExport(
        string $fileVersionId,
        string $projectId,
        string $companyId,
        string $owningRecordType,
        string $owningRecordId,
        int $businessVersion,
        ?string $contractId,
    ): ?FileVersionMetadata {
        $version = FileVersion::query()
            ->where('file_version_id', $fileVersionId)
            ->where('project_id', $projectId)
            ->whereNull('scope_tender_id')
            ->where(static function ($query) use ($companyId): void {
                $query->whereNull('scope_company_id')
                    ->orWhere('scope_company_id', $companyId);
            })
            ->when($contractId !== null, static function ($query) use ($contractId): void {
                $query->where(static function ($query) use ($contractId): void {
                    $query->whereNull('scope_contract_id')
                        ->orWhere('scope_contract_id', $contractId);
                });
            })
            ->where('owning_record_type', $owningRecordType)
            ->where('owning_record_id', $owningRecordId)
            ->where('owning_business_version', $businessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->first();

        return $version === null ? null : $this->metadata($version);
    }

    public function findOriginalTenderPrequalificationVersions(
        array $fileVersionIds,
        string $projectId,
        string $companyId,
        string $tenderId,
        string $registrationId,
        int $registrationBusinessVersion,
    ): array {
        if ($fileVersionIds === []) {
            return [];
        }

        return FileVersion::query()
            ->whereIn('file_version_id', $fileVersionIds)
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $companyId)
            ->where('scope_company_id', $companyId)
            ->where('scope_tender_id', $tenderId)
            ->whereNull('scope_contract_id')
            ->where('owning_record_type', 'tender.prequalification-evidence')
            ->where('owning_record_id', $registrationId)
            ->where('owning_business_version', $registrationBusinessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->orderBy('evidence_kind')
            ->orderBy('file_version_id')
            ->get()
            ->map(fn (FileVersion $version): FileVersionMetadata => $this->metadata($version))
            ->all();
    }

    public function listOriginalTenderPrequalificationVersions(
        string $projectId,
        string $companyId,
        string $tenderId,
        string $registrationId,
        int $registrationBusinessVersion,
    ): array {
        return FileVersion::query()
            ->where('project_id', $projectId)
            ->where('uploader_company_id', $companyId)
            ->where('scope_company_id', $companyId)
            ->where('scope_tender_id', $tenderId)
            ->whereNull('scope_contract_id')
            ->where('owning_record_type', 'tender.prequalification-evidence')
            ->where('owning_record_id', $registrationId)
            ->where('owning_business_version', $registrationBusinessVersion)
            ->where('lifecycle', 'original')
            ->whereNull('replaces_file_version_id')
            ->orderBy('evidence_kind')
            ->orderBy('server_recorded_at')
            ->get()
            ->map(fn (FileVersion $version): FileVersionMetadata => $this->metadata($version))
            ->all();
    }

    private function metadata(FileVersion $version): FileVersionMetadata
    {
        return new FileVersionMetadata(
            metadataId: $version->id,
            id: $version->file_version_id,
            fileId: $version->file_id,
            filename: $version->filename,
            mediaType: $version->media_type,
            uploaderActorId: $version->uploader_actor_id,
            uploaderCompanyId: $version->uploader_company_id,
            serverRecordedAt: $version->server_recorded_at->toISOString(),
            evidenceRef: [
                'fileVersionId' => $version->file_version_id,
                'fileId' => $version->file_id,
                'objectVersionId' => $version->object_version_id,
                'checksumSha256' => $version->checksum_sha256,
                'scope' => array_filter([
                    'projectId' => $version->project_id,
                    'companyId' => $version->scope_company_id,
                    'contractId' => $version->scope_contract_id,
                    'tenderId' => $version->scope_tender_id,
                ], static fn (?string $value): bool => $value !== null),
                'owningBusinessVersion' => [
                    'recordType' => $version->owning_record_type,
                    'recordId' => $version->owning_record_id,
                    'businessVersion' => $version->owning_business_version,
                ],
            ],
            lifecycle: $version->lifecycle,
            replacesFileVersionId: $version->replaces_file_version_id,
            sourceDesignEvidenceRef: $version->source_design_evidence_ref,
            correction: $version->correction,
            evidenceKind: $version->evidence_kind,
            expiresAt: $version->expires_at?->toDateString(),
        );
    }
}
