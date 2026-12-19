<?php

namespace App\Modules\Design\Services;

use App\Models\User;
use App\Modules\Design\Jobs\ConvertDesignRevisionForViewer;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRepository;
use App\Modules\Design\Repositories\Contracts\DesignDrawingRevisionRepository;
use App\Modules\Design\Repositories\Contracts\DesignViewerDerivativeRepository;
use App\Modules\Design\Services\Autodesk\AutodeskViewerException;
use App\Modules\Design\Services\Autodesk\AutodeskViewerGateway;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Str;

/**
 * Opens one exact Design revision in the Autodesk viewer (spec 300). Authorization and exact-version checks
 * match DownloadDesignDrawingRevisionEvidence; the caller supplies only the project/drawing/revision tuple.
 */
final readonly class RequestDesignRevisionViewer
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspaceAccess,
        private DesignDrawingRepository $drawings,
        private DesignDrawingRevisionRepository $revisions,
        private DesignRevisionEvidenceFile $evidenceFile,
        private DesignViewerDerivativeRepository $derivatives,
        private AutodeskViewerGateway $gateway,
    ) {}

    /**
     * @return array{status: 'not-found'|'not-configured'|'unsupported'|'unavailable'|'preparing'|'failed'|'ready', viewer?: array{document_urn: string, access_token: string, expires_in: int, region: string}}
     */
    public function execute(User $user, string $projectId, string $drawingId, string $revisionId, bool $retry = false): array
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

        return $this->open($account, $projectId, $drawingId, $revisionId, $revision, $retry);
    }

    /**
     * A bidder's issued tender drawing (owner request 19 Dec 2026). The caller has already proved that this account may
     * download exactly this file version of the tender, so no design workspace access is asked for here.
     *
     * @return array{status: 'not-found'|'not-configured'|'unsupported'|'unavailable'|'preparing'|'failed'|'ready', viewer?: array{document_urn: string, access_token: string, expires_in: int, region: string}}
     */
    public function openIssuedTenderFile(User $user, string $projectId, string $drawingId, string $revisionId, string $fileVersionId, bool $retry = false): array
    {
        $account = $this->authority->customerAccountFor($user);
        $revision = $this->revisions->findForDrawing($projectId, $drawingId, $revisionId);
        if ($account === null || $revision === null || (string) $revision->file_version_id !== $fileVersionId) {
            return ['status' => 'not-found'];
        }

        return $this->open($account, $projectId, $drawingId, $revisionId, $revision, $retry);
    }

    /** @return array{status: 'not-found'|'not-configured'|'unsupported'|'unavailable'|'preparing'|'failed'|'ready', viewer?: array{document_urn: string, access_token: string, expires_in: int, region: string}} */
    private function open(object $account, string $projectId, string $drawingId, string $revisionId, object $revision, bool $retry): array
    {
        $fileVersionId = (string) $revision->file_version_id;
        $businessVersion = (int) $revision->business_revision;
        $metadata = $this->evidenceFile->find($projectId, $revision);
        if ($metadata === null) {
            return ['status' => 'not-found'];
        }

        // Concealed checks above come first so an outsider cannot learn whether the provider is on.
        if (! $this->gateway->isConfigured()) {
            return ['status' => 'not-configured'];
        }
        if (! DesignRevisionViewerEligibility::supportsFilename((string) $metadata->filename)) {
            return ['status' => 'unsupported'];
        }
        // Autodesk detects the drawing format from the object name, so the conversion keeps the extension.
        $extension = strtolower(pathinfo((string) $metadata->filename, PATHINFO_EXTENSION));

        $evidence = $metadata->evidenceRef;
        $objectVersionId = $evidence['objectVersionId'] ?? null;
        $checksum = $evidence['checksumSha256'] ?? null;
        if (($evidence['fileVersionId'] ?? null) !== $fileVersionId
            || ! is_string($objectVersionId) || $objectVersionId === ''
            || ! is_string($checksum) || preg_match('/^[a-f0-9]{64}$/', $checksum) !== 1) {
            return ['status' => 'unavailable'];
        }

        $audit = [
            'actor_customer_account_id' => $account->id,
            'company_id' => $account->company_id,
            'project_id' => $projectId,
            'drawing_id' => $drawingId,
            'revision_id' => $revisionId,
            'file_version_id' => $fileVersionId,
            'business_version' => $businessVersion,
        ];

        $derivative = $this->derivatives->findForFile($fileVersionId, $checksum);
        if ($derivative === null) {
            $created = $this->derivatives->createPending([
                'id' => $id = (string) Str::uuid(),
                'project_id' => $projectId,
                'drawing_id' => $drawingId,
                'revision_id' => $revisionId,
                'file_version_id' => $fileVersionId,
                'checksum_sha256' => $checksum,
                'object_version_id' => $objectVersionId,
                'requested_by_customer_account_id' => $account->id,
                'company_id' => $account->company_id,
            ]);
            if ($created) {
                $this->audit('design.drawing-revision.viewer.requested', $audit);
                ConvertDesignRevisionForViewer::dispatch($id, $extension);
            }

            return ['status' => 'preparing'];
        }

        if ($derivative->status === 'failed') {
            if (! $retry) {
                return ['status' => 'failed'];
            }
            if ($this->derivatives->resetFailedToPending($derivative->id)) {
                $this->audit('design.drawing-revision.viewer.requested', $audit);
                ConvertDesignRevisionForViewer::dispatch($derivative->id, $extension);
            }

            return ['status' => 'preparing'];
        }

        if ($derivative->status === 'translating') {
            try {
                $state = $this->gateway->translationState((string) $derivative->autodesk_urn);
            } catch (AutodeskViewerException) {
                return ['status' => 'unavailable'];
            }
            if ($state === 'failed') {
                $this->derivatives->markFailed($derivative->id, 'translation-failed');

                return ['status' => 'failed'];
            }
            if ($state === 'ready') {
                $this->derivatives->markReady($derivative->id);
                $derivative = $this->derivatives->findById($derivative->id);
            }
        }

        if ($derivative === null || $derivative->status !== 'ready') {
            return ['status' => 'preparing'];
        }

        try {
            $token = $this->gateway->viewerToken();
        } catch (AutodeskViewerException) {
            return ['status' => 'unavailable'];
        }
        $this->audit('design.drawing-revision.viewer.opened', $audit);

        return ['status' => 'ready', 'viewer' => [
            'document_urn' => (string) $derivative->autodesk_urn,
            'access_token' => $token['access_token'],
            'expires_in' => $token['expires_in'],
            'region' => $this->gateway->viewerRegion(),
        ]];
    }

    /** @param array<string, mixed> $context */
    private function audit(string $action, array $context): void
    {
        $this->revisions->recordEvidenceDeliveryAudit([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $context['actor_customer_account_id'],
            'company_id' => $context['company_id'],
            'project_id' => $context['project_id'],
            'record_id' => $context['revision_id'],
            'metadata' => [
                'drawingId' => $context['drawing_id'],
                'revisionId' => $context['revision_id'],
                'fileVersionId' => $context['file_version_id'],
                'businessVersion' => $context['business_version'],
            ],
            'occurred_at' => now(),
        ]);
    }
}
