<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Modules\ControlledEvidence\DTOs\ScopedFileReplacement;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/**
 * Appends a corrected private source version. Earlier issue pins stay untouched because this
 * service owns only Controlled Evidence rows and never rewrites the original FileVersion.
 */
final readonly class ReplaceScopedEvidenceFileVersion
{
    public function __construct(
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    public function handle(ScopedFileReplacement $command): ?FileVersionMetadata
    {
        if (! $command->isStillAuthorized() || trim($command->correctionReason) === '') {
            return null;
        }

        $original = $this->versions->findOriginalVersionForOwner(
            $command->originalFileVersionId,
            $command->projectId,
            $command->uploaderCompanyId,
            $command->owningRecordType,
            $command->owningRecordId,
            $command->businessVersion,
            $command->contractId,
        );
        if ($original === null) {
            return null;
        }

        $filename = basename(str_replace('\\', '/', $command->file->getClientOriginalName()));
        if ($filename === '' || ! $command->file->isValid()) {
            throw new RuntimeException('The replacement evidence file is invalid or unavailable.');
        }

        $objectVersionId = (string) Str::uuid();
        $stored = null;
        $committed = false;
        try {
            $stored = $this->objects->store($command->file, $objectVersionId);
            $metadata = $this->metadata($command, $original, $filename, $stored);

            DB::transaction(function () use ($command, $original, $metadata): void {
                if (! $command->isStillAuthorized() || $this->versions->findOriginalVersionForOwner(
                    $original->id,
                    $command->projectId,
                    $command->uploaderCompanyId,
                    $command->owningRecordType,
                    $command->owningRecordId,
                    $command->businessVersion,
                    $command->contractId,
                ) === null) {
                    throw new ReplacementDenied;
                }

                $this->versions->appendReplacement($metadata);
            });

            $committed = true;

            return $metadata;
        } catch (ReplacementDenied) {
            return null;
        } finally {
            if ($stored !== null && ! $committed) {
                $this->discard($stored->objectVersionId);
            }
        }
    }

    private function metadata(ScopedFileReplacement $command, FileVersionMetadata $original, string $filename, StoredEvidenceObjectVersion $stored): FileVersionMetadata
    {
        $fileVersionId = (string) Str::uuid();
        $owner = $original->evidenceRef['owningBusinessVersion'];

        return new FileVersionMetadata(
            metadataId: 'file-version:'.$fileVersionId,
            id: $fileVersionId,
            fileId: $original->fileId,
            filename: $filename,
            mediaType: $command->file->getMimeType() ?: 'application/octet-stream',
            uploaderActorId: $command->uploaderActorId,
            uploaderCompanyId: $command->uploaderCompanyId,
            serverRecordedAt: now()->toIso8601String(),
            evidenceRef: [
                'fileVersionId' => $fileVersionId,
                'fileId' => $original->fileId,
                'objectVersionId' => $stored->objectVersionId,
                'checksumSha256' => $stored->checksumSha256,
                'scope' => $original->evidenceRef['scope'],
                'owningBusinessVersion' => $owner,
            ],
            lifecycle: 'replacement',
            replacesFileVersionId: $original->id,
            sourceDesignEvidenceRef: null,
            correction: [
                'actorId' => $command->uploaderActorId,
                'serverTime' => now()->toIso8601String(),
                'reason' => trim($command->correctionReason),
                'linkedRecordRef' => $owner,
            ],
            evidenceKind: $original->evidenceKind,
            expiresAt: $command->replaceExpiry ? $command->expiresAt : $original->expiresAt,
        );
    }

    private function discard(string $objectVersionId): void
    {
        try {
            $this->objects->discardUncommitted($objectVersionId);
        } catch (Throwable $exception) {
            report($exception);
        }
    }
}

final class ReplacementDenied extends RuntimeException {}
