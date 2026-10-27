<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;

/** Lists submitted Site drawings only for a currently appointed, authorized Consultant reviewer. */
final readonly class SiteContractorDrawingReviewQueue
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private ApprovedDesignRevisionReader $designs, private SiteContractorDrawingRepository $drawings) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }
        $items = [];
        $authorized = false;
        foreach ($this->drawings->submittedForReviewForContract($contract->id, $contract->businessVersion) as $drawing) {
            $allowed = $this->access->allows(new ScopedAccessRequest($account->id, 'site.drawing.review', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', discipline: $drawing->discipline, recordState: 'submitted'));
            $authorized = $authorized || $allowed;
            if (! $allowed || $drawing->project_id !== $contract->projectId || $drawing->contractor_company_id !== $contract->awardedCompanyId
                || $this->designs->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id) === null) {
                continue;
            }
            $items[] = ['ref' => ['recordType' => 'shop-drawing', 'recordId' => $drawing->id, 'businessVersion' => (int) $drawing->business_version], 'discipline' => $drawing->discipline, 'drawingNumber' => $drawing->drawing_number, 'title' => $drawing->title, 'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $drawing->design_revision_id, 'businessVersion' => (int) $drawing->design_revision_business_version]];
        }

        return $authorized ? ['status' => 'ready', 'items' => $items] : ['status' => 'inaccessible', 'items' => []];
    }
}
