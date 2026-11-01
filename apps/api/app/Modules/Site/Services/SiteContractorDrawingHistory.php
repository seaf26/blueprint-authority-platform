<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;

/** Lists immutable negative drawing decisions visible to the current awarded Contractor. */
final readonly class SiteContractorDrawingHistory
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteContractorDrawingRepository $drawings,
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

        $items = [];
        foreach ($this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $account->company_id) as $review) {
            if (! $this->canSubmit($account->id, $contract->projectId, $contract->id, $review->discipline)) {
                continue;
            }
            $items[] = [
                'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => $review->drawing_id, 'businessVersion' => (int) $review->drawing_business_version],
                'reviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => $review->review_id, 'businessVersion' => (int) $review->review_business_version],
                'decision' => $review->decision,
                'reason' => $review->reason,
                'discipline' => $review->discipline,
                'drawingNumber' => $review->drawing_number,
                'title' => $review->title,
                'seriesRevision' => (int) $review->series_revision,
                'decidedAt' => (string) $review->decided_at,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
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
