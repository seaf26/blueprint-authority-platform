<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Modules\ControlledEvidence\DTOs\ScopedFileReplacement;
use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

/** Appends one exact, idempotent correction while preserving the source version. */
final readonly class ReplaceScopedEvidenceFileVersion
{
    public function __construct(
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    public function handle(ScopedFileReplacement $command): FileVersionReplacementOutcome
    {
        $filename = basename(str_replace('\\', '/', $command->file->getClientOriginalName()));
        $sourcePath = $command->file->getRealPath();
        $checksum = $sourcePath === false ? false : hash_file('sha256', $sourcePath);
        if (! $command->file->isValid() || $filename === '' || $checksum === false || trim($command->correctionReason) === '') {
            throw new RuntimeException('The replacement evidence file or correction reason is invalid or unavailable.');
        }

        $mediaType = $command->file->getMimeType() ?: 'application/octet-stream';
        $fingerprint = hash('sha256', json_encode([
            'command_id' => $command->commandId,
            'original_file_version_id' => $command->originalFileVersionId,
            'project_id' => $command->projectId,
            'contract_id' => $command->contractId,
            'owning_record_type' => $command->owningRecordType,
            'owning_record_id' => $command->owningRecordId,
            'business_version' => $command->businessVersion,
            'uploader_actor_id' => $command->uploaderActorId,
            'uploader_company_id' => $command->uploaderCompanyId,
            'correction_reason' => trim($command->correctionReason),
            'replace_expiry' => $command->replaceExpiry,
            'expires_at' => $command->expiresAt,
            'filename' => $filename,
            'media_type' => $mediaType,
            'checksum_sha256' => $checksum,
        ], JSON_THROW_ON_ERROR));

        $priorReceipt = $this->findReceipt($command);
        if ($priorReceipt !== null) {
            if (! $command->isStillAuthorized()) {
                return FileVersionReplacementOutcome::denied();
            }

            return $this->outcomeForPriorReceipt($command, $priorReceipt, $fingerprint);
        }
        if ($this->versions->replacementCommandIdExists($command->commandId) || ! $command->isStillAuthorized()) {
            return FileVersionReplacementOutcome::denied();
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
            return FileVersionReplacementOutcome::denied();
        }

        $objectVersionId = (string) Str::uuid();
        $stored = null;
        try {
            $stored = $this->objects->store($command->file, $objectVersionId);
            if (! hash_equals($checksum, $stored->checksumSha256)) {
                throw new RuntimeException('Stored replacement bytes do not match the source upload.');
            }
            $metadata = $this->metadata($command, $original, $filename, $mediaType, $stored);

            try {
                $outcome = DB::transaction(function () use ($command, $original, $metadata, $fingerprint): FileVersionReplacementOutcome {
                    $receipt = $this->findReceipt($command);
                    if ($receipt !== null) {
                        if (! $command->isStillAuthorized()) {
                            return FileVersionReplacementOutcome::denied();
                        }

                        return $this->outcomeForPriorReceipt($command, $receipt, $fingerprint);
                    }
                    if ($this->versions->replacementCommandIdExists($command->commandId)) {
                        return FileVersionReplacementOutcome::denied();
                    }
                    $lockedOriginal = $this->versions->findOriginalVersionForOwner(
                        $original->id,
                        $command->projectId,
                        $command->uploaderCompanyId,
                        $command->owningRecordType,
                        $command->owningRecordId,
                        $command->businessVersion,
                        $command->contractId,
                        true,
                    );
                    if ($lockedOriginal === null || ! $command->isStillAuthorized()) {
                        return FileVersionReplacementOutcome::denied();
                    }

                    $this->versions->appendReplacement($metadata, $command->commandId, $fingerprint);

                    return FileVersionReplacementOutcome::created($metadata);
                });
            } catch (QueryException $exception) {
                if (! $this->versions->replacementCommandIdExists($command->commandId)) {
                    throw $exception;
                }

                $this->discard($stored->objectVersionId);
                $stored = null;
                $receipt = $this->findReceipt($command);
                if ($receipt !== null && $command->isStillAuthorized()) {
                    return $this->outcomeForPriorReceipt($command, $receipt, $fingerprint);
                }

                return FileVersionReplacementOutcome::denied();
            }

            if ($outcome->status === 'created') {
                $stored = null;
            } elseif ($stored !== null) {
                $this->discard($stored->objectVersionId);
                $stored = null;
            }

            return $outcome;
        } catch (Throwable $exception) {
            if ($stored !== null) {
                $this->discard($stored->objectVersionId);
            }

            throw $exception;
        }
    }

    /** @return array{command_fingerprint:string,file_version_id:string}|null */
    private function findReceipt(ScopedFileReplacement $command): ?array
    {
        return $this->versions->findReplacementReceipt(
            $command->commandId,
            ScopedFileVersionLookup::forReplacement($command),
        );
    }

    /** @param array{command_fingerprint:string,file_version_id:string} $receipt */
    private function outcomeForPriorReceipt(
        ScopedFileReplacement $command,
        array $receipt,
        string $fingerprint,
    ): FileVersionReplacementOutcome {
        if (! hash_equals($receipt['command_fingerprint'], $fingerprint)) {
            return FileVersionReplacementOutcome::retryConflict();
        }

        $metadata = $this->versions->findReplacementByFileVersionId(
            $receipt['file_version_id'],
            $command->originalFileVersionId,
            ScopedFileVersionLookup::forReplacement($command),
        );

        return $metadata === null
            ? FileVersionReplacementOutcome::denied()
            : FileVersionReplacementOutcome::replayed($metadata);
    }

    private function metadata(
        ScopedFileReplacement $command,
        FileVersionMetadata $original,
        string $filename,
        string $mediaType,
        StoredEvidenceObjectVersion $stored,
    ): FileVersionMetadata {
        $fileVersionId = (string) Str::uuid();
        $owner = $original->evidenceRef['owningBusinessVersion'];
        $serverRecordedAt = now()->toIso8601String();

        return new FileVersionMetadata(
            metadataId: 'file-version:'.$fileVersionId,
            id: $fileVersionId,
            fileId: $original->fileId,
            filename: $filename,
            mediaType: $mediaType,
            uploaderActorId: $command->uploaderActorId,
            uploaderCompanyId: $command->uploaderCompanyId,
            serverRecordedAt: $serverRecordedAt,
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
                'serverTime' => $serverRecordedAt,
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
