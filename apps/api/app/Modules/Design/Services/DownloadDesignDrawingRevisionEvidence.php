<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceStreamCompletion;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;
use Throwable;

final readonly class DownloadDesignDrawingRevisionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignDrawingRepository $drawings,
        private DesignDrawingRevisionRepository $revisions,
        private FileVersionRepository $fileVersions,
        private PrivateEvidenceObjectStore $objects,
    ) {}

    /** @return array{status:string,stream?:resource,filename?:string,expected_bytes?:int,audit_context?:array<string,mixed>} */
    public function execute(User $user, string $projectId, string $drawingId, string $revisionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }

        $drawing = $this->drawings->findForProject($projectId, $drawingId);
        $revision = $this->revisions->findForDrawing($projectId, $drawingId, $revisionId);
        if ($drawing === null || $revision === null || $revision->file_version_id === '' || $revision->discipline !== $drawing->discipline) {
            return ['status' => 'not-found'];
        }

        if (! $this->workspaceAccess->customerAccountCanRead($account->id, $projectId, [$drawing->discipline])) {
            return ['status' => 'not-found'];
        }

        $fileVersionId = (string) $revision->file_version_id;
        $businessVersion = (int) $revision->business_revision;
        $metadata = $this->fileVersions->findOriginalDesignRevisionVersion(
            $fileVersionId,
            $projectId,
            (string) $revision->uploader_company_id,
            $revisionId,
            $businessVersion,
        );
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
        $expectedBytes = is_array($stat) ? $stat['size'] : null;
        if (! is_int($expectedBytes) || $expectedBytes < 0) {
            fclose($stream);

            return ['status' => 'unavailable'];
        }

        $auditContext = [
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'drawing_id' => $drawingId,
            'revision_id' => $revisionId,
            'file_version_id' => $fileVersionId,
            'business_version' => $businessVersion,
        ];
        try {
            $this->revisions->recordEvidenceDeliveryAudit([
                'id' => (string) Str::uuid(),
                'action' => 'design.drawing-revision.evidence.download.started',
                'actor_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
                'project_id' => $projectId,
                'record_id' => $revisionId,
                'metadata' => [
                    'drawingId' => $drawingId,
                    'revisionId' => $revisionId,
                    'fileVersionId' => $fileVersionId,
                    'businessVersion' => $businessVersion,
                    'expectedBytes' => $expectedBytes,
                ],
                'occurred_at' => now(),
            ]);
        } catch (Throwable $exception) {
            fclose($stream);
            throw $exception;
        }

        return [
            'status' => 'ready',
            'stream' => $stream,
            'filename' => $metadata->filename,
            'expected_bytes' => $expectedBytes,
            'audit_context' => $auditContext,
        ];
    }

    /** @param array<string,mixed> $auditContext */
    public function recordCompleted(array $auditContext, mixed $stream, int|false $bytesSent, bool $connectionAborted): void
    {
        if (! PrivateEvidenceStreamCompletion::isComplete($stream, $bytesSent, $connectionAborted)) {
            return;
        }

        $this->revisions->recordEvidenceDeliveryAudit([
            'id' => (string) Str::uuid(),
            'action' => 'design.drawing-revision.evidence.download.completed',
            'actor_customer_account_id' => (string) $auditContext['actor_customer_account_id'],
            'company_id' => (string) $auditContext['company_id'],
            'project_id' => (string) $auditContext['project_id'],
            'record_id' => (string) $auditContext['revision_id'],
            'metadata' => [
                'drawingId' => (string) $auditContext['drawing_id'],
                'revisionId' => (string) $auditContext['revision_id'],
                'fileVersionId' => (string) $auditContext['file_version_id'],
                'businessVersion' => (int) $auditContext['business_version'],
                'bytesSent' => $bytesSent,
            ],
            'occurred_at' => now(),
        ]);
    }
}
