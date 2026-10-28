<?php

namespace App\Modules\ControlledEvidence\DTOs;

use Closure;
use Illuminate\Http\UploadedFile;

/** Trusted command input for appending a corrected private source version. */
final readonly class ScopedFileReplacement
{
    /** @param Closure(): bool $stillAuthorized */
    public function __construct(
        public UploadedFile $file,
        public string $commandId,
        public string $originalFileVersionId,
        public string $uploaderActorId,
        public string $uploaderCompanyId,
        public string $projectId,
        public string $contractId,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $businessVersion,
        public string $correctionReason,
        public Closure $stillAuthorized,
        public ?string $expiresAt = null,
        public bool $replaceExpiry = false,
    ) {}

    /** @phpstan-impure */
    public function isStillAuthorized(): bool
    {
        return ($this->stillAuthorized)();
    }
}
