<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Http\UploadedFile;

/** Uploads an appointed Design Consultant's evidence only while the exact RFI is routed. */
final readonly class UploadSiteRfiAnswerAttachment
{
    private const ROLES = ['consultant-discipline-engineer'];

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteRfiRepository $rfis, private ApprovedDesignRevisionReader $designRevisions, private UploadScopedEvidenceFileVersion $uploads) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function execute(User $user, string $contractId, string $rfiId, string $answerId, string $commandId, UploadedFile $file): array
    {
        $source = $this->source($user, $contractId, $rfiId);
        if ($source === null) {
            return ['status' => 'inaccessible'];
        }
        $upload = $this->uploads->handle(new ScopedFileUpload(file: $file, commandId: $commandId, uploaderActorId: $source['actorId'], uploaderCompanyId: $source['companyId'], projectId: $source['projectId'], owningRecordType: 'site-rfi-answer', owningRecordId: $answerId, businessVersion: 1, stillAuthorized: fn (bool $replay): bool => $this->source($user, $contractId, $rfiId) !== null, scopeCompanyId: $source['companyId'], scopeContractId: $contractId, evidenceKind: 'site-rfi-answer-attachment', commandContext: ['contractId' => $contractId, 'rfiId' => $rfiId, 'answerId' => $answerId, 'businessVersion' => 1]));

        return match ($upload->status) {
            'created' => ['status' => 'committed', 'result' => $upload->record], 'replayed' => ['status' => 'replayed', 'result' => $upload->record], 'retry-conflict' => ['status' => 'retry-conflict'], default => ['status' => 'denied']
        };
    }

    /** @return array{actorId:string,companyId:string,projectId:string}|null */
    private function source(User $user, string $contractId, string $rfiId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        $rfi = $this->rfis->rfi($rfiId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $rfi === null || $rfi->contract_id !== $contract->id || $rfi->project_id !== $contract->projectId || $rfi->state !== 'routed') {
            return null;
        }

        $refs = json_decode((string) $rfi->drawing_refs, true);
        if (! is_array($refs) || count($refs) !== 1 || ! is_array($refs[0]) || ($refs[0]['recordType'] ?? null) !== 'shop-drawing'
            || ! is_string($refs[0]['recordId'] ?? null) || ! is_int($refs[0]['businessVersion'] ?? null) || $this->rfis->routes($rfiId) === []) {
            return null;
        }
        $drawing = $this->rfis->contractorDrawing($refs[0]['recordId']);
        if ($drawing === null || $drawing->project_id !== $contract->projectId || $drawing->contract_id !== $contract->id
            || $drawing->contractor_company_id !== $contract->awardedCompanyId || $drawing->status !== 'approved-for-field'
            || $drawing->discipline === null || (int) $drawing->contract_business_version !== $contract->businessVersion
            || (int) $drawing->business_version !== $refs[0]['businessVersion']) {
            return null;
        }
        $design = $this->designRevisions->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id);
        if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $drawing->discipline)
            || ! $this->access->allows(new ScopedAccessRequest($account->id, 'site.rfi.respond', ScopedGrantScope::project($contract->projectId), AppointmentRequirement::Design, now(), self::ROLES, phase: 'Execution', discipline: $drawing->discipline, recordState: 'routed'))) {
            return null;
        }

        return ['actorId' => $account->id, 'companyId' => $account->company_id, 'projectId' => $contract->projectId];
    }
}
