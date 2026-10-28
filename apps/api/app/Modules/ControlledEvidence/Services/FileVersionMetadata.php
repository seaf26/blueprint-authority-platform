<?php

namespace App\Modules\ControlledEvidence\Services;

/** Closed internal metadata result. It contains no storage locator or provider data. */
final readonly class FileVersionMetadata
{
    /** @param array<string, mixed> $evidenceRef
     * @param  array<string, mixed>|null  $sourceDesignEvidenceRef
     * @param  array<string, mixed>|null  $correction
     */
    public function __construct(
        public string $metadataId,
        public string $id,
        public string $fileId,
        public string $filename,
        public string $mediaType,
        public string $uploaderActorId,
        public string $uploaderCompanyId,
        public string $serverRecordedAt,
        public array $evidenceRef,
        public string $lifecycle,
        public ?string $replacesFileVersionId,
        public ?array $sourceDesignEvidenceRef,
        public ?array $correction,
        public ?string $evidenceKind = null,
        public ?string $expiresAt = null,
    ) {}

    /** @return array<string, mixed> */
    public function toArray(): array
    {
        return [
            'metadataId' => $this->metadataId,
            'id' => $this->id,
            'fileId' => $this->fileId,
            'filename' => $this->filename,
            'mediaType' => $this->mediaType,
            'uploaderActorId' => $this->uploaderActorId,
            'uploaderCompanyId' => $this->uploaderCompanyId,
            'serverRecordedAt' => $this->serverRecordedAt,
            'evidenceRef' => $this->evidenceRef,
            'lifecycle' => $this->lifecycle,
            'replacesFileVersionId' => $this->replacesFileVersionId,
            'sourceDesignEvidenceRef' => $this->sourceDesignEvidenceRef,
            'correction' => $this->correction,
            'evidenceKind' => $this->evidenceKind,
            'expiresAt' => $this->expiresAt,
        ];
    }
}
