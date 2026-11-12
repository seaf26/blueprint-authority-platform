<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;

final readonly class ReadMySealedTenderBid
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ReadIssuedTenderDocuments $issuedDocuments,
        private TenderSealedBidRepository $bids,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)
            || $this->issuedDocuments->execute($user, $tenderId)['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }
        $package = $this->bids->packageById($tenderId);
        if ($package === null || $package['state'] !== 'published' || $package['owner_company_id'] === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.bid.submit', ScopedGrantScope::tender($package['project_id'], $tenderId), AppointmentRequirement::None,
            now(), ['contractor-estimator'], phase: 'Tender', recordState: 'published',
        ));
        if ($roles === []) {
            return ['status' => 'denied'];
        }
        $draft = $this->bids->draftForCompany($tenderId, $actor->company_id);
        $evidence = $draft === null ? [] : $this->bids->draftEvidence($draft['id']);
        $draftTeam = $draft === null ? [] : $this->bids->draftTeamMembers($draft['id']);
        $financialEnvelopeId = $draft === null ? null : $this->bids->financialEnvelopeIdForDraft($draft['id']);
        $bid = $this->bids->bidForCompany($tenderId, $actor->company_id);
        $currentBid = $bid === null ? null : $this->bids->currentBidVersion($tenderId, $actor->company_id);
        $deadline = $this->bids->currentBidDeadlineVersion($tenderId);
        if (($bid !== null && $currentBid === null) || $deadline === null) {
            return ['status' => 'inaccessible'];
        }
        $timestamp = $bid['server_received_at'] ?? null;

        return ['status' => 'ready', 'data' => [
            'tender_id' => $tenderId,
            'package_business_version' => (int) $package['business_version'],
            'package_record_version' => (int) $package['record_version'],
            'draft_id' => $draft['id'] ?? null,
            'status' => $bid !== null ? 'submitted' : ($draft['status'] ?? 'not-started'),
            'technical_file_version_id' => $currentBid['technical_file_version_id'] ?? $evidence['technical']['file_version_id'] ?? null,
            'financial_envelope_id' => $currentBid['financial_envelope_id'] ?? $financialEnvelopeId,
            'draft_team_members' => array_map(static fn (array $member): array => [
                'member_id' => $member['id'],
                'name' => $member['name'],
                'role' => $member['role'],
                'cv_file_version_id' => $member['cv_file_version_id'],
                'cv_version' => (int) $member['cv_version'],
            ], $draftTeam),
            'team_members' => $bid === null ? [] : array_map(static fn (array $member): array => ['member_id' => $member['id'], 'bid_id' => $member['sealed_bid_id'], 'bid_version' => (int) $member['bid_version'], 'name' => $member['name'], 'role' => $member['role'], 'cv_file_version_id' => $member['cv_file_version_id'], 'cv_version' => (int) $member['cv_version']], $this->bids->bidTeamMembers($bid['id'])),
            'receipt' => $bid === null ? null : [
                'record_type' => 'tender.bid', 'record_id' => $bid['id'], 'business_version' => (int) $bid['business_version'],
                'server_received_at' => now()->parse($timestamp)->toISOString(),
            ],
            'revision' => $currentBid === null ? null : [
                'current_bid_id' => $currentBid['bid_id'],
                'current_bid_version' => $currentBid['business_version'],
                'expected_concurrency_version' => $currentBid['record_version'],
                'deadline_at' => now()->parse($deadline['deadline_at'])->toISOString(),
                'deadline_version' => (int) $deadline['business_version'],
            ],
        ]];
    }
}
