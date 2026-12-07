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
use App\Modules\Site\Repositories\Contracts\SiteGradeDNcrRepository;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;
use Illuminate\Support\Carbon;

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
        private SiteRfiRepository $rfis,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,redo_ncrs:list<array<string,mixed>>,rfi_answers:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => [], 'redo_ncrs' => [], 'rfi_answers' => []];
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
            if ($source === null || ! SiteDisciplineMap::covers($source->discipline, $drawing->discipline) || $evidence === null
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
            if ($item->projectId !== $contract->projectId || $item->sourceFileVersionId !== $contract->termsFileVersionId) {
                continue;
            }
            // An MEP BOQ line is offered once for each of Mechanical, Electrical and Plumbing, each under its own grant.
            foreach (SiteDisciplineMap::siteDisciplines($item->discipline) as $discipline) {
                $authorized = SiteDisciplineMap::covers($item->discipline, $discipline)
                    && $this->access->allows(new ScopedAccessRequest(
                        $account->id,
                        'site.ir.submit',
                        ScopedGrantScope::contract($contract->projectId, $contract->id),
                        AppointmentRequirement::None,
                        now(),
                        ['contractor-site-engineer'],
                        phase: 'Execution',
                        discipline: $discipline,
                        recordState: 'draft',
                    ));
                $hasCurrentAuthority = $hasCurrentAuthority || $authorized;
                if (! $authorized || ! isset($drawingsByDiscipline[$discipline])) {
                    continue;
                }
                $items[] = [
                    'id' => $item->id,
                    'itemCode' => $item->itemCode,
                    'description' => $item->description,
                    'discipline' => $discipline,
                    'unit' => $item->unit,
                    'location' => $item->location,
                    'drawings' => $drawingsByDiscipline[$discipline],
                ];
            }
        }

        if (! $hasCurrentAuthority) {
            return ['status' => 'inaccessible', 'items' => [], 'redo_ncrs' => [], 'rfi_answers' => []];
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

        return ['status' => 'ready', 'items' => $items, 'redo_ncrs' => $redoNcrs, 'rfi_answers' => $this->rfiAnswerOptions($account->id, $contract->projectId, $contract->id, $contract->businessVersion)];
    }

    /** @return list<array{answerRef:array{recordType:string,recordId:string,businessVersion:int},subject:string,issuedAt:string,requiresReinspection:bool}> */
    private function rfiAnswerOptions(string $accountId, string $projectId, string $contractId, int $contractBusinessVersion): array
    {
        if (! $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.rfi.read',
            ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::None,
            now(),
            ['contractor-site-engineer'],
            phase: 'Execution',
            recordState: 'answered',
        ))) {
            return [];
        }

        $answers = [];
        foreach ($this->rfis->forSubmitterInContract($projectId, $contractId, $accountId) as $rfi) {
            if ($rfi->state !== 'answered' || (int) $rfi->contract_business_version !== $contractBusinessVersion) {
                continue;
            }
            $answer = $this->rfis->answer($rfi->id);
            if ($answer === null || $answer->issued_at === null) {
                continue;
            }
            $answers[] = [
                'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => $answer->id, 'businessVersion' => (int) $answer->business_version],
                'subject' => $rfi->subject,
                'issuedAt' => Carbon::parse($answer->issued_at)->toISOString(),
                'requiresReinspection' => (bool) $answer->requires_reinspection,
            ];
        }

        return $answers;
    }

    private function evidenceBusinessVersion(string $evidenceRef): ?int
    {
        $decoded = json_decode($evidenceRef, true);
        $version = is_array($decoded) ? ($decoded['owningBusinessVersion']['businessVersion'] ?? null) : null;

        return is_int($version) && $version > 0 ? $version : null;
    }
}
