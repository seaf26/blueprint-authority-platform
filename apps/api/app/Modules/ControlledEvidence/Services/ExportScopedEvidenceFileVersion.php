<?php

namespace App\Modules\ControlledEvidence\Services;

use App\Modules\ControlledEvidence\DTOs\ScopedEvidenceExportRequest;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Foundation\Authorization\ActionAuthorizationRequest;
use App\Modules\Foundation\Authorization\ActionScope;
use App\Modules\Foundation\Authorization\CurrentActionAuthority;
use App\Modules\Foundation\Authorization\CurrentActionExecutionGuard;

/**
 * Resolves a private exact source only after live project/company export authority is established.
 *
 * Delivery remains outside this service until an approved export API/output contract exists.
 */
final readonly class ExportScopedEvidenceFileVersion
{
    private const PERMISSION = 'design.evidence.export';

    public function __construct(
        private CurrentActionAuthority $authority,
        private CurrentActionExecutionGuard $actionGuard,
        private FileVersionRepository $versions,
    ) {}

    public function resolve(ScopedEvidenceExportRequest $request): ?FileVersionMetadata
    {
        $current = $this->authority->resolve();
        if ($current === null) {
            return null;
        }

        $metadata = null;
        $this->actionGuard->execute(
            new ActionAuthorizationRequest(
                self::PERMISSION,
                new ActionScope($request->projectId, $current->actor->companyId, $request->contractId),
                $request->owningRecordId,
            ),
            function () use (&$metadata, $request, $current): void {
                $metadata = $this->versions->findOriginalVersionForExport(
                    $request->fileVersionId,
                    $request->projectId,
                    $current->actor->companyId,
                    $request->owningRecordType,
                    $request->owningRecordId,
                    $request->businessVersion,
                    $request->contractId,
                );
            },
        );

        return $metadata;
    }
}
