<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadDesignConceptFile
{
    public function __construct(
        private DesignWorkspaceAccess $workspaceAccess,
        private CurrentCustomerAuthority $authority,
        private DesignConceptApprovalRepository $concepts,
        private FileVersionRepository $fileVersions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,stream?:resource,filename?:string,media_type?:string,expected_bytes?:int,audit_context?:array<string,mixed>} */
    public function execute(User $user, string $projectId, string $conceptId, string $fileVersionId): array
    {
        if (! in_array('architectural', $this->workspaceAccess->visibleDisciplinesForCurrentUser($user, $projectId), true)) {
            return ['status' => 'not-found'];
        }
        $submission = $this->concepts->findSubmission($projectId, $conceptId);
        if ($submission === null || $submission['file_version_id'] !== $fileVersionId) {
            return ['status' => 'not-found'];
        }
        $metadata = $this->fileVersions->findOriginalVersionForOwner(
            $fileVersionId,
            $projectId,
            $submission['submitted_by_company_id'],
            'design.concept',
            DesignConceptApprovalService::fileOwnerId($submission),
            (int) $submission['business_version'],
        );
        if ($metadata === null) {
            return ['status' => 'not-found'];
        }
        $objectVersionId = $metadata->evidenceRef['objectVersionId'] ?? null;
        $checksum = $metadata->evidenceRef['checksumSha256'] ?? null;
        if (! is_string($objectVersionId) || $objectVersionId === '' || ! is_string($checksum) || preg_match('/^[a-f0-9]{64}$/', $checksum) !== 1) {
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
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            fclose($stream);

            return ['status' => 'not-found'];
        }
        $auditContext = [
            'actor_customer_account_id' => $actor->id,
            'company_id' => $actor->company_id,
            'project_id' => $projectId,
            'concept_id' => $conceptId,
            'file_version_id' => $fileVersionId,
            'expected_bytes' => $stat['size'],
        ];
        try {
            $this->concepts->recordDeliveryAudit([
                'id' => (string) Str::uuid(),
                'action' => 'design.concept-file.preview.started',
                'actor_customer_account_id' => $actor->id,
                'company_id' => $actor->company_id,
                'project_id' => $projectId,
                'record_id' => $conceptId,
                'metadata' => ['fileVersionId' => $fileVersionId, 'expectedBytes' => $stat['size']],
                'occurred_at' => now(),
            ]);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return ['status' => 'ready', 'stream' => $stream, 'filename' => $metadata->filename, 'media_type' => $metadata->mediaType, 'expected_bytes' => $stat['size'], 'audit_context' => $auditContext];
    }

    /** @param array<string,mixed> $auditContext */
    public function recordCompleted(array $auditContext, mixed $stream, int|false $bytesSent, bool $connectionAborted): void
    {
        if (! PrivateEvidenceStreamCompletion::isComplete($stream, $bytesSent, $connectionAborted) || $bytesSent !== (int) $auditContext['expected_bytes']) {
            return;
        }
        $this->concepts->recordDeliveryAudit([
            'id' => (string) Str::uuid(),
            'action' => 'design.concept-file.preview.completed',
            'actor_customer_account_id' => (string) $auditContext['actor_customer_account_id'],
            'company_id' => (string) $auditContext['company_id'],
            'project_id' => (string) $auditContext['project_id'],
            'record_id' => (string) $auditContext['concept_id'],
            'metadata' => ['fileVersionId' => (string) $auditContext['file_version_id'], 'bytesSent' => $bytesSent],
            'occurred_at' => now(),
        ]);
    }
}
