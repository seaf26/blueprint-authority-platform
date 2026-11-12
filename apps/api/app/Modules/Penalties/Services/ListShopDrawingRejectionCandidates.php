<?php

namespace App\Modules\Penalties\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Services\ListConsultantSiteSlaBreaches;
use App\Modules\Site\Services\ListSiteContractorDrawingEscalations;
use Illuminate\Support\Facades\DB;

/** Read-only Penalties projection of Site rejection history; it never creates a penalty event. */
final readonly class ListShopDrawingRejectionCandidates
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ListConsultantSiteSlaBreaches $rulesPreviewAccess,
        private ListSiteContractorDrawingEscalations $siteEscalations,
        private ResolvePenaltyRulesProvenance $rulesProvenance,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function execute(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $siteContract = $this->contracts->contractForSite($contractId);
        if ($account === null || $siteContract === null || $siteContract->state !== 'Active'
            || $siteContract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contractId, $siteContract->businessVersion) === null
            || ! $this->canReadOwnerCandidate($account->id, $siteContract->projectId, $contractId)) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $source = $this->siteEscalations->list($user, $contractId);
        if ($source['status'] !== 'ready') {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $contract = DB::table('contracts')->where('id', $contractId)
            ->first(['tender_package_id', 'tender_business_version']);
        if ($contract === null || ! is_string($contract->tender_package_id) || $contract->tender_package_id === ''
            || (int) $contract->tender_business_version < 1) {
            return ['status' => 'unavailable', 'items' => []];
        }

        $previewScope = $this->rulesPreviewAccess->execute($user, $contractId, 1);
        $rules = $previewScope['status'] === 'ready'
            ? $this->rulesProvenance->resolve($contract->tender_package_id)
            : null;
        $mapping = $rules?->status === 'available'
            && $rules->mapping?->packageBusinessVersion === (int) $contract->tender_business_version
            ? $rules->mapping
            : null;

        return [
            'status' => 'ready',
            'items' => array_map(static fn (array $item): array => [
                'source_ref' => $item['reviewRef'],
                'drawing_ref' => $item['drawingRef'],
                'rejection_number' => $item['rejectionNumber'],
                'decision' => $item['decision'],
                'reason' => $item['reason'],
                'discipline' => $item['discipline'],
                'drawing_number' => $item['drawingNumber'],
                'title' => $item['title'],
                'series_revision' => $item['seriesRevision'],
                'decided_at' => $item['decidedAt'],
                'history' => array_map(static fn (array $historyItem): array => [
                    'source_ref' => $historyItem['reviewRef'],
                    'drawing_ref' => $historyItem['drawingRef'],
                    'rejection_number' => $historyItem['rejectionNumber'],
                    'decision' => $historyItem['decision'],
                    'reason' => $historyItem['reason'],
                    'decided_at' => $historyItem['decidedAt'],
                ], $item['history']),
                // Presence of an issued rule source does not interpret the rule or approve a charge.
                'status' => 'source-only-no-penalty-event',
                'issued_penalty_rules_ref' => $mapping === null ? null : [
                    'recordType' => $mapping->rulesRecordType,
                    'recordId' => $mapping->rulesRecordId,
                    'businessVersion' => $mapping->rulesBusinessVersion,
                    'fileVersionId' => $mapping->issuedFileVersionId,
                ],
            ], $source['items']),
        ];
    }

    private function canReadOwnerCandidate(string $accountId, string $projectId, string $contractId): bool
    {
        foreach (['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'] as $discipline) {
            if ($this->access->allows(new ScopedAccessRequest(
                $accountId,
                'contract.read',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                now(),
                // Match the existing private penalty-rules stream's Owner-only role.
                ['owner-administrator'],
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'rejected',
            ))) {
                return true;
            }
        }

        return false;
    }
}
