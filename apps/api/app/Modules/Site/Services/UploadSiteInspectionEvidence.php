<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;

/** Uploads one Contractor photo for a future IR target after resolving its exact current sources. */
final readonly class UploadSiteInspectionEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private SiteInspectionSubmissionOptions $options,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $targetId, string $workItemId, string $drawingId, int $drawingBusinessVersion, string $commandId, UploadedFile $file): array
    {
        if (! in_array($file->getMimeType(), ['image/jpeg', 'image/png', 'image/webp'], true)) {
            return ['status' => 'invalid-file'];
        }
        $source = $this->source($user, $contractId, $workItemId, $drawingId, $drawingBusinessVersion);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }

        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $source['actorId'],
            uploaderCompanyId: $source['companyId'],
            projectId: $source['projectId'],
            owningRecordType: 'inspection-request',
            owningRecordId: $targetId,
            businessVersion: 1,
            stillAuthorized: fn (bool $isReplay): bool => $this->source($user, $contractId, $workItemId, $drawingId, $drawingBusinessVersion) !== null,
            scopeCompanyId: $source['companyId'],
            scopeContractId: $contractId,
            evidenceKind: 'inspection-evidence',
            commandContext: ['contractId' => $contractId, 'targetId' => $targetId, 'workItemId' => $workItemId, 'drawingId' => $drawingId, 'drawingBusinessVersion' => $drawingBusinessVersion],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId, string $workItemId, string $drawingId, int $drawingBusinessVersion): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return null;
        }
        $result = $this->options->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return null;
        }
        foreach ($result['items'] as $item) {
            if ($item['id'] !== $workItemId) {
                continue;
            }
            foreach ($item['drawings'] as $drawing) {
                if ($drawing['id'] === $drawingId && $drawing['businessVersion'] === $drawingBusinessVersion) {
                    $contract = $this->contracts->contractForSite($contractId);

                    return $contract === null ? null : ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
                }
            }
        }

        return null;
    }
}
