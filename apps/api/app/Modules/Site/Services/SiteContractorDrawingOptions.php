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
use App\Modules\Site\Contracts\SiteDisciplineMap;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;

/** Lists exact current Design revisions a current Contractor engineer may use for a proposed Site drawing. */
final readonly class SiteContractorDrawingOptions
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private SiteContractorDrawingRepository $drawings,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,resubmissionOptions:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $account->company_id !== $contract->awardedCompanyId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => [], 'resubmissionOptions' => []];
        }

        $items = [];
        foreach ($this->designRevisions->currentApprovedForProject($contract->projectId) as $revision) {
            // An MEP revision is offered once for each of Mechanical, Electrical and Plumbing the engineer may submit for.
            foreach (SiteDisciplineMap::siteDisciplines($revision->discipline) as $discipline) {
                if (! SiteDisciplineMap::covers($revision->discipline, $discipline)
                    || ! $this->canSubmit($account->id, $contract->projectId, $contract->id, $discipline)) {
                    continue;
                }
                $items[] = [
                    'discipline' => $discipline,
                    'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $revision->revisionId, 'businessVersion' => $revision->businessVersion],
                ];
            }
        }

        $resubmissionOptions = [];
        foreach ($this->drawings->resubmissionOptionsForContract($contract->id, $contract->businessVersion, $account->company_id) as $option) {
            if (! $this->canSubmit($account->id, $contract->projectId, $contract->id, $option->discipline)) {
                continue;
            }
            $resubmissionOptions[] = [
                'parentReviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $option->review_id, 'businessVersion' => (int) $option->review_business_version],
                'decision' => $option->decision,
                'reason' => $option->reason,
                'discipline' => $option->discipline,
                'drawingNumber' => $option->drawing_number,
                'title' => $option->title,
                'seriesRevision' => (int) $option->series_revision,
            ];
        }

        return ['status' => 'ready', 'items' => $items, 'resubmissionOptions' => $resubmissionOptions];
    }

    private function canSubmit(string $accountId, string $projectId, string $contractId, string $discipline): bool
    {
        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.drawing.submit',
            ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::None,
            now(),
            ['contractor-site-engineer'],
            phase: 'Execution',
            discipline: $discipline,
            recordState: 'draft',
        ));
    }
}
