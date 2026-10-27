<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\DTOs\ScopedFileVersionLookup;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;
use Throwable;

final readonly class UploadScopedEvidenceFileVersion
{
    public function __construct(
        private FileVersionRepository $versions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    public function handle(ScopedFileUpload $command): FileVersionUploadOutcome
    {
        $filename = basename(str_replace('\\', '/', $command->file->getClientOriginalName()));
        $sourcePath = $command->file->getRealPath();
        $checksum = $sourcePath === false ? false : hash_file('sha256', $sourcePath);
        if (! $command->file->isValid() || $filename === '' || $checksum === false) {
            throw new RuntimeException('The uploaded evidence file is invalid or unavailable.');
        }

        $mediaType = $command->file->getMimeType() ?: 'application/octet-stream';
        $fingerprintFacts = [
            'command_id' => $command->commandId,
            'project_id' => $command->projectId,
            'owning_record_type' => $command->owningRecordType,
            'owning_record_id' => $command->owningRecordId,
            'business_version' => $command->businessVersion,
            'uploader_actor_id' => $command->uploaderActorId,
            'uploader_company_id' => $command->uploaderCompanyId,
            'evidence_kind' => $command->evidenceKind,
            'expires_at' => $command->expiresAt,
            'scope_tender_id' => $command->scopeTenderId,
            'scope_contract_id' => $command->scopeContractId,
            'filename' => $filename,
            'media_type' => $mediaType,
            'checksum_sha256' => $checksum,
        ];
        if ($command->commandContext !== []) {
            $fingerprintFacts['command_context'] = $command->commandContext;
        }
        $fingerprint = hash('sha256', json_encode($fingerprintFacts, JSON_THROW_ON_ERROR));

        $priorReceipt = $this->findReceipt($command);
        if ($priorReceipt !== null) {
            if (! $command->isStillAuthorized(true)) {
                return FileVersionUploadOutcome::denied();
            }

            return $this->outcomeForPriorReceipt($command, $priorReceipt, $fingerprint);
        }
        if ($this->versions->uploadCommandIdExists($command->commandId)) {
            return FileVersionUploadOutcome::denied();
        }
        if (! $command->isStillAuthorized(false)) {
            return FileVersionUploadOutcome::denied();
        }

        $fileVersionId = (string) Str::uuid();
        $objectVersionId = (string) Str::uuid();
        $fileId = (string) Str::uuid();
        $storedObject = null;

        try {
            $storedObject = $this->objects->store($command->file, $objectVersionId);
            if (! hash_equals($checksum, $storedObject->checksumSha256)) {
                throw new RuntimeException('Stored evidence bytes do not match the source upload.');
            }

            $serverRecordedAt = now()->toIso8601String();
            $metadata = new FileVersionMetadata(
                metadataId: 'file-version:'.$fileVersionId,
                id: $fileVersionId,
                fileId: $fileId,
                filename: $filename,
                mediaType: $mediaType,
                uploaderActorId: $command->uploaderActorId,
                uploaderCompanyId: $command->uploaderCompanyId,
                serverRecordedAt: $serverRecordedAt,
                evidenceRef: [
                    'fileVersionId' => $fileVersionId,
                    'fileId' => $fileId,
                    'objectVersionId' => $storedObject->objectVersionId,
                    'checksumSha256' => $storedObject->checksumSha256,
                    'scope' => array_filter([
                        'projectId' => $command->projectId,
                        'companyId' => $command->scopeCompanyId,
                        'contractId' => $command->scopeContractId,
                        'tenderId' => $command->scopeTenderId,
                    ], static fn (?string $value): bool => $value !== null),
                    'owningBusinessVersion' => [
                        'recordType' => $command->owningRecordType,
                        'recordId' => $command->owningRecordId,
                        'businessVersion' => $command->businessVersion,
                    ],
                ],
                lifecycle: 'original',
                replacesFileVersionId: null,
                sourceDesignEvidenceRef: null,
                correction: null,
                evidenceKind: $command->evidenceKind,
                expiresAt: $command->expiresAt,
            );

            try {
                $outcome = DB::transaction(function () use ($command, $metadata, $fingerprint): FileVersionUploadOutcome {
                    $receipt = $this->findReceipt($command);
                    if ($receipt !== null) {
                        if (! $command->isStillAuthorized(true)) {
                            return FileVersionUploadOutcome::denied();
                        }

                        return $this->outcomeForPriorReceipt($command, $receipt, $fingerprint);
                    }
                    if ($this->versions->uploadCommandIdExists($command->commandId)) {
                        return FileVersionUploadOutcome::denied();
                    }

                    if (! $command->isStillAuthorized(false)) {
                        return FileVersionUploadOutcome::denied();
                    }

                    $this->versions->appendUpload($metadata, $command->commandId, $fingerprint);
                    $command->recordCreatedVersion($metadata);

                    return FileVersionUploadOutcome::created($this->publicRecord($metadata));
                });
            } catch (QueryException $exception) {
                if (! $this->versions->uploadCommandIdExists($command->commandId)) {
                    throw $exception;
                }

                $this->discard($storedObject->objectVersionId);
                $storedObject = null;

                $receipt = $this->findReceipt($command);
                if ($receipt !== null && $command->isStillAuthorized(true)) {
                    return $this->outcomeForPriorReceipt($command, $receipt, $fingerprint);
                }

                return FileVersionUploadOutcome::denied();
            }

            if ($outcome->status === 'created') {
                $storedObject = null;
            } else {
                $this->discard($storedObject->objectVersionId);
                $storedObject = null;
            }

            return $outcome;
        } catch (Throwable $exception) {
            if ($storedObject !== null) {
                $this->discard($storedObject->objectVersionId);
            }

            throw $exception;
        }
    }

    /** @return array{command_fingerprint:string,file_version_id:string}|null */
    private function findReceipt(ScopedFileUpload $command): ?array
    {
        return $this->versions->findUploadReceipt(
            $command->commandId,
            ScopedFileVersionLookup::forUpload($command),
        );
    }

    /** @param array{command_fingerprint:string,file_version_id:string} $receipt */
    private function outcomeForPriorReceipt(ScopedFileUpload $command, array $receipt, string $fingerprint): FileVersionUploadOutcome
    {
        if (! hash_equals($receipt['command_fingerprint'], $fingerprint)) {
            return FileVersionUploadOutcome::retryConflict();
        }

        $metadata = $this->versions->findByFileVersionId(
            $receipt['file_version_id'],
            ScopedFileVersionLookup::forUpload($command),
        );

        return $metadata === null
            ? FileVersionUploadOutcome::denied()
            : FileVersionUploadOutcome::replayed($this->publicRecord($metadata));
    }

    /** @return array<string, string> */
    private function publicRecord(FileVersionMetadata $metadata): array
    {
        return [
            'file_version_id' => $metadata->id,
            'filename' => $metadata->filename,
            'media_type' => $metadata->mediaType,
            'uploader_actor_id' => $metadata->uploaderActorId,
            'project_id' => $metadata->evidenceRef['scope']['projectId'],
            'server_recorded_at' => $metadata->serverRecordedAt,
        ];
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
