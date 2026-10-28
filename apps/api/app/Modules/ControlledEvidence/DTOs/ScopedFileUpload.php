<?php

namespace App\Modules\ControlledEvidence\DTOs;

use App\Modules\ControlledEvidence\Services\FileVersionMetadata;
use Closure;
use Illuminate\Http\UploadedFile;

final readonly class ScopedFileUpload
{
    /** @param Closure(bool): bool $stillAuthorized */
    public function __construct(
        public UploadedFile $file,
        public string $commandId,
        public string $uploaderActorId,
        public string $uploaderCompanyId,
        public string $projectId,
        public string $owningRecordType,
        public string $owningRecordId,
        public int $businessVersion,
        public Closure $stillAuthorized,
        public ?string $scopeCompanyId = null,
        public ?string $evidenceKind = null,
        public ?string $expiresAt = null,
        public ?string $scopeTenderId = null,
        public ?Closure $onCreated = null,
        /** @var array<string, scalar|null> */
        public array $commandContext = [],
        public ?string $scopeContractId = null,
    ) {}

    /** @phpstan-impure */
    public function isStillAuthorized(bool $isReplay): bool
    {
        return ($this->stillAuthorized)($isReplay);
    }

    /** @phpstan-impure */
    public function recordCreatedVersion(FileVersionMetadata $metadata): void
    {
        if ($this->onCreated !== null) {
            ($this->onCreated)($metadata);
        }
    }
}
