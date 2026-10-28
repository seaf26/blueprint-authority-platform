<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\UploadedFile;

/** Creates one private original FileVersion for a proposed Site Contractor drawing. */
final readonly class UploadSiteContractorDrawingEvidence
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractorDrawingOptions $options,
        private SiteContractSourceReader $contracts,
        private UploadScopedEvidenceFileVersion $uploads,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $drawingId, string $revisionId, int $revisionVersion, string $discipline, string $commandId, UploadedFile $file): array
    {
        if (! in_array($file->getMimeType(), ['application/pdf'], true)) {
            return ['status' => 'invalid-file'];
        }
        $account = $this->authority->customerAccountFor($user);
        $source = $account === null ? null : $this->source($user, $contractId, $revisionId, $revisionVersion, $discipline);
        if ($account === null || $source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $account->id,
            uploaderCompanyId: $account->company_id,
            projectId: $source['projectId'],
            owningRecordType: 'shop-drawing',
            owningRecordId: $drawingId,
            businessVersion: 1,
            stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId, $revisionId, $revisionVersion, $discipline) !== null,
            scopeCompanyId: $account->company_id,
            scopeContractId: $contractId,
            evidenceKind: 'shop-drawing',
            commandContext: ['contractId' => $contractId, 'drawingId' => $drawingId, 'designRevisionId' => $revisionId, 'designRevisionBusinessVersion' => $revisionVersion, 'discipline' => $discipline],
        ));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record],
            'replayed' => ['status' => 'replayed', 'result' => $upload->record],
            'retry-conflict' => ['status' => 'retry-conflict'],
            default => ['status' => 'denied'],
        };
    }

    /**
     * @return array{projectId:string}|null
     *
     * @phpstan-impure
     */
    private function source(User $user, string $contractId, string $revisionId, int $revisionVersion, string $discipline): ?array
    {
        $contract = $this->contracts->contractForSite($contractId);
        if ($contract === null) {
            return null;
        }
        $result = $this->options->list($user, $contractId);
        foreach ($result['items'] as $item) {
            $ref = $item['designRevisionRef'];
            if ($item['discipline'] === $discipline && $ref['recordId'] === $revisionId && $ref['businessVersion'] === $revisionVersion) {
                return ['projectId' => $contract->projectId];
            }
        }

        return null;
    }
}
