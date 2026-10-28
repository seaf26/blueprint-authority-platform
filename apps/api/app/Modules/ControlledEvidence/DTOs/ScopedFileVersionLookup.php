<?php

namespace App\Modules\ControlledEvidence\DTOs;

final readonly class ScopedFileVersionLookup
{
    public function __construct(
        public string $projectId,
        public string $uploaderActorId,
        public string $uploaderCompanyId,
        public ?string $scopeCompanyId,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $businessVersion,
        public ?string $scopeTenderId = null,
        public ?string $scopeContractId = null,
    ) {}

    public static function forUpload(ScopedFileUpload $upload): self
    {
        return new self(
            projectId: $upload->projectId,
            uploaderActorId: $upload->uploaderActorId,
            uploaderCompanyId: $upload->uploaderCompanyId,
            scopeCompanyId: $upload->scopeCompanyId,
            owningRecordType: $upload->owningRecordType,
            owningRecordId: $upload->owningRecordId,
            businessVersion: $upload->businessVersion,
            scopeTenderId: $upload->scopeTenderId,
            scopeContractId: $upload->scopeContractId,
        );
    }

    public static function forReplacement(ScopedFileReplacement $replacement): self
    {
        return new self(
            projectId: $replacement->projectId,
            uploaderActorId: $replacement->uploaderActorId,
            uploaderCompanyId: $replacement->uploaderCompanyId,
            scopeCompanyId: $replacement->uploaderCompanyId,
            owningRecordType: $replacement->owningRecordType,
            owningRecordId: $replacement->owningRecordId,
            businessVersion: $replacement->businessVersion,
            scopeContractId: $replacement->contractId,
        );
    }
}
