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
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;

/** Lists only sources a current Contractor engineer may use to request an inspection. */
final readonly class SiteInspectionSubmissionOptions
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractorDrawingRepository $drawings,
        private SiteGradeDNcrRepository $gradeDNcrs,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,redo_ncrs:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => [], 'redo_ncrs' => []];
        }

        $drawingsByDiscipline = [];
        foreach ($this->drawings->approvedForFieldForContract($contract->id, $contract->businessVersion) as $drawing) {
            if ($drawing->project_id !== $contract->projectId || $drawing->contractor_company_id !== $contract->awardedCompanyId) {
                continue;
            }
            $source = $this->designRevisions->findCurrentApproved(
                $contract->projectId,
                $drawing->design_drawing_id,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->design_file_version_id,
            );
            $ownerVersion = $this->evidenceBusinessVersion($drawing->evidence_ref);
            $evidence = $ownerVersion === null ? null : $this->fileVersions->findOriginalVersionForOwner(
                $drawing->file_version_id,
                $contract->projectId,
                $contract->awardedCompanyId,
                'shop-drawing',
                $drawing->id,
                $ownerVersion,
                $contract->id,
            );
            if ($source === null || $source->discipline !== $drawing->discipline || $evidence === null
                || $evidence->uploaderCompanyId !== $contract->awardedCompanyId) {
                continue;
            }
            $drawingsByDiscipline[$drawing->discipline][] = [
                'id' => $drawing->id,
                'businessVersion' => (int) $drawing->business_version,
                'drawingNumber' => $drawing->drawing_number,
                'title' => $drawing->title,
                'discipline' => $drawing->discipline,
            ];
        }

        $items = [];
        $hasCurrentAuthority = false;
        foreach ($this->contracts->workItemsForSite($contract->id, $contract->businessVersion) as $item) {
            $authorized = $item->projectId === $contract->projectId
                && $item->sourceFileVersionId === $contract->termsFileVersionId
                && $this->access->allows(new ScopedAccessRequest(
                    $account->id,
                    'site.ir.submit',
                    ScopedGrantScope::contract($contract->projectId, $contract->id),
                    AppointmentRequirement::None,
                    now(),
                    ['contractor-site-engineer'],
                    phase: 'Execution',
                    discipline: $item->discipline,
                    recordState: 'draft',
                ));
            $hasCurrentAuthority = $hasCurrentAuthority || $authorized;
            if (! $authorized || ! isset($drawingsByDiscipline[$item->discipline])) {
                continue;
            }
            $items[] = [
                'id' => $item->id,
                'itemCode' => $item->itemCode,
                'description' => $item->description,
                'discipline' => $item->discipline,
                'unit' => $item->unit,
                'location' => $item->location,
                'drawings' => $drawingsByDiscipline[$item->discipline],
            ];
        }

        if (! $hasCurrentAuthority) {
            return ['status' => 'inaccessible', 'items' => [], 'redo_ncrs' => []];
        }

        $permittedWorkItemIds = array_fill_keys(array_column($items, 'id'), true);
        $redoNcrs = [];
        foreach ($this->gradeDNcrs->openForContract($contract->id, $contract->businessVersion) as $ncr) {
            if (! isset($permittedWorkItemIds[$ncr->contract_work_item_id]) || ! isset($drawingsByDiscipline[$ncr->discipline])) {
                continue;
            }
            $redoNcrs[] = [
                'id' => $ncr->id,
                'businessVersion' => (int) $ncr->business_version,
                'workItemId' => $ncr->contract_work_item_id,
                'discipline' => $ncr->discipline,
                'locationGrid' => $ncr->location_grid,
                'reason' => $ncr->reason,
            ];
        }

        return ['status' => 'ready', 'items' => $items, 'redo_ncrs' => $redoNcrs];
    }

    private function evidenceBusinessVersion(string $evidenceRef): ?int
    {
        $decoded = json_decode($evidenceRef, true);
        $version = is_array($decoded) ? ($decoded['owningBusinessVersion']['businessVersion'] ?? null) : null;

        return is_int($version) && $version > 0 ? $version : null;
    }
}
