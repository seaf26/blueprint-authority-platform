<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;

/** Lists only current approved Contractor drawings usable for a scoped Site RFI. */
final readonly class SiteRfiSubmissionOptions
{
    /** @var list<string> */
    private const SUBMIT_ROLES = ['contractor-site-engineer'];

    /** @var list<string> */
    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractorDrawingRepository $drawings,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $hasAnyDisciplineGrant = false;
        foreach (self::DISCIPLINES as $discipline) {
            $hasAnyDisciplineGrant = $hasAnyDisciplineGrant || $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.rfi.submit',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::None,
                now(),
                self::SUBMIT_ROLES,
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'submitted',
            ));
        }
        if (! $hasAnyDisciplineGrant) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->drawings->approvedForFieldForContract($contract->id, $contract->businessVersion) as $drawing) {
            if ($drawing->project_id !== $contract->projectId || $drawing->contractor_company_id !== $contract->awardedCompanyId
                || ! $this->access->allows(new ScopedAccessRequest(
                    $account->id,
                    'site.rfi.submit',
                    ScopedGrantScope::contract($contract->projectId, $contract->id),
                    AppointmentRequirement::None,
                    now(),
                    self::SUBMIT_ROLES,
                    phase: 'Execution',
                    discipline: $drawing->discipline,
                    recordState: 'submitted',
                ))) {
                continue;
            }
            $design = $this->designRevisions->findCurrentApproved(
                $contract->projectId,
                $drawing->design_drawing_id,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->design_file_version_id,
            );
            $ownerVersion = $this->evidenceBusinessVersion($drawing->evidence_ref);
            $file = $ownerVersion === null ? null : $this->fileVersions->findOriginalVersionForOwner(
                $drawing->file_version_id,
                $contract->projectId,
                $contract->awardedCompanyId,
                'shop-drawing',
                $drawing->id,
                $ownerVersion,
                $contract->id,
            );
            if ($design === null || ! SiteDisciplineMap::covers($design->discipline, $drawing->discipline) || $file === null
                || $file->uploaderCompanyId !== $contract->awardedCompanyId) {
                continue;
            }
            $items[] = [
                'id' => $drawing->id,
                'businessVersion' => (int) $drawing->business_version,
                'drawingNumber' => $drawing->drawing_number,
                'title' => $drawing->title,
                'discipline' => $drawing->discipline,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function evidenceBusinessVersion(string $evidenceRef): ?int
    {
        $decoded = json_decode($evidenceRef, true);
        $version = is_array($decoded) ? ($decoded['owningBusinessVersion']['businessVersion'] ?? null) : null;

        return is_int($version) && $version > 0 ? $version : null;
    }
}
