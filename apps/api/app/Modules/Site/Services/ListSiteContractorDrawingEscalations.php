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

/** Read-only third-and-later shop-drawing rejection history for current scoped reviewers. */
final readonly class ListSiteContractorDrawingEscalations
{
    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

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
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $seriesHistory = [];
        $rejectionNumbers = [];
        foreach ($this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $contract->awardedCompanyId) as $review) {
            $seriesId = (string) $review->series_id;
            $rejectionNumber = $rejectionNumbers[$seriesId] = ($rejectionNumbers[$seriesId] ?? 0) + 1;
            $entry = [
                'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => (string) $review->drawing_id, 'businessVersion' => (int) $review->drawing_business_version],
                'reviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => (string) $review->review_id, 'businessVersion' => (int) $review->review_business_version],
                'decision' => (string) $review->decision,
                'reason' => (string) $review->reason,
                'discipline' => (string) $review->discipline,
                'drawingNumber' => (string) $review->drawing_number,
                'title' => (string) $review->title,
                'seriesRevision' => (int) $review->series_revision,
                'rejectionNumber' => $rejectionNumber,
                'warningIssued' => $rejectionNumber <= 2,
                'decidedAt' => (string) $review->decided_at,
            ];
            $seriesHistory[$seriesId][] = $entry;
        }

        if (! $this->canReadAny($account->id, $account->company_id, $contract->ownerCompanyId, $contract->projectId, $contract->id)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($seriesHistory as $history) {
            if (count($history) < 3) {
                continue;
            }
            foreach (array_slice($history, 2) as $entry) {
                if ($this->canReadSeries($account->id, $account->company_id, $contract->ownerCompanyId, $contract->projectId, $contract->id, $entry['discipline'])) {
                    $items[] = [...$entry, 'history' => $history];
                }
            }
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function canReadAny(string $accountId, string $companyId, string $ownerCompanyId, string $projectId, string $contractId): bool
    {
        foreach (self::DISCIPLINES as $discipline) {
            if ($this->canReadSeries($accountId, $companyId, $ownerCompanyId, $projectId, $contractId, $discipline)) {
                return true;
            }
        }

        return false;
    }

    private function canReadSeries(string $accountId, string $companyId, string $ownerCompanyId, string $projectId, string $contractId, string $discipline): bool
    {
        if ($companyId === $ownerCompanyId) {
            return $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'contract.read',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                now(),
                ['owner-administrator', 'owner-ceo', 'owner-project-manager'],
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'rejected',
            ));
        }

        return $this->access->allows(new ScopedAccessRequest(
            $accountId,
            'site.drawing.review',
            ScopedGrantScope::contract($projectId, $contractId),
            AppointmentRequirement::Execution,
            now(),
            ['execution-site-engineer'],
            phase: 'Execution',
            discipline: $discipline,
            // This grant governs Consultant drawing reviews; the listed rows are the immutable outcomes of those reviews.
            recordState: 'submitted',
        ));
    }
}
