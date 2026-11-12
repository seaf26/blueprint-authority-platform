<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadAssignedDesignTransmittalFile
{
    private const REVIEWER_ROLE = 'owner-technical-reviewer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignTransmittalRepository $transmittals,
        private FileVersionRepository $fileVersions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,stream?:resource,filename?:string,expected_bytes?:int,audit_context?:array<string,mixed>} */
    public function execute(User $user, string $projectId, string $transmittalId, string $fileVersionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || $project->ownerCompanyId === null
            || $account->company_id !== $project->ownerCompanyId
            || ! $this->authority->canPerformProjectAction(
                $user,
                'design.workspace.read',
                $projectId,
                AppointmentRequirement::None,
                [self::REVIEWER_ROLE],
                phase: 'Design',
            )) {
            return ['status' => 'not-found'];
        }

        $transmittal = $this->transmittals->findAssignedReceivedForReviewer($projectId, $transmittalId, $account->id);
        if ($transmittal === null || $transmittal->recipient_company_id !== $account->company_id || $transmittal->sent_at === null) {
            return ['status' => 'not-found'];
        }

        $metadata = null;
        $snapshot = $transmittal->included_revision_snapshot;
        if ($snapshot !== []) {
            foreach ($snapshot as $revision) {
                if ($revision['file_version_id'] !== $fileVersionId) {
                    continue;
                }
                $revisionId = $revision['revision_id'];
                $businessVersion = $revision['business_version'];
                if ($businessVersion < 1) {
                    return ['status' => 'not-found'];
                }
                $metadata = $this->fileVersions->findOriginalDesignRevisionVersion(
                    $fileVersionId,
                    $projectId,
                    $transmittal->consultant_company_id,
                    $revisionId,
                    $businessVersion,
                );
                break;
            }
        }

        if ($metadata === null && $transmittal->cover_letter_file_version_id === $fileVersionId) {
            $metadata = $this->fileVersions->findOriginalVersionForOwner(
                $fileVersionId,
                $projectId,
                $transmittal->consultant_company_id,
                'design-transmittal',
                $transmittalId,
                1,
            );
        }
        if ($metadata === null) {
            return ['status' => 'not-found'];
        }

        $evidence = $metadata->evidenceRef;
        $objectVersionId = $evidence['objectVersionId'] ?? null;
        $checksum = $evidence['checksumSha256'] ?? null;
        if (($evidence['fileVersionId'] ?? null) !== $fileVersionId
            || ! is_string($objectVersionId) || $objectVersionId === ''
            || ! is_string($checksum) || preg_match('/^[a-f0-9]{64}$/', $checksum) !== 1) {
            return ['status' => 'unavailable'];
        }

        $stream = $this->objects->open($objectVersionId, $checksum);
        if (! is_resource($stream)) {
            return ['status' => 'unavailable'];
        }
        $stat = fstat($stream);
        if (! is_array($stat) || $stat['size'] < 0) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $auditContext = [
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'transmittal_id' => $transmittalId,
            'file_version_id' => $fileVersionId,
            'expected_bytes' => $stat['size'],
        ];
        try {
            $this->transmittals->recordEvidenceDeliveryAudit([
                'id' => (string) Str::uuid(),
                'action' => 'design.transmittal-file.download.started',
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $projectId,
                'record_id' => $transmittalId,
                'metadata' => ['fileVersionId' => $fileVersionId, 'expectedBytes' => $stat['size']],
                'occurred_at' => now(),
            ]);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'stream' => $stream, 'filename' => $metadata->filename, 'expected_bytes' => $stat['size'], 'audit_context' => $auditContext];
    }

    /** @param array<string,mixed> $auditContext */
    public function recordCompleted(array $auditContext, mixed $stream, int|false $bytesSent, bool $connectionAborted): void
    {
        if (! PrivateEvidenceStreamCompletion::isComplete($stream, $bytesSent, $connectionAborted)
            || $bytesSent !== (int) $auditContext['expected_bytes']) {
            return;
        }

        $this->transmittals->recordEvidenceDeliveryAudit([
            'id' => (string) Str::uuid(),
            'action' => 'design.transmittal-file.download.completed',
            'actor_customer_account_id' => (string) $auditContext['actor_customer_account_id'],
            'company_id' => (string) $auditContext['company_id'],
            'project_id' => (string) $auditContext['project_id'],
            'record_id' => (string) $auditContext['transmittal_id'],
            'metadata' => ['fileVersionId' => (string) $auditContext['file_version_id'], 'bytesSent' => $bytesSent],
            'occurred_at' => now(),
        ]);
    }
}
