<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderSealedBidRepository;
use Illuminate\Support\Facades\DB;

final readonly class SubmitSealedTenderBid
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ReadIssuedTenderDocuments $issuedDocuments,
        private TenderSealedBidRepository $bids,
    ) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,technical_file_version_id:string,financial_envelope_id:string} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }
        if ($input['technical_file_version_id'] === $input['financial_envelope_id']) {
            return ['status' => 'evidence-invalid'];
        }
        $issued = $this->issuedDocuments->execute($user, $tenderId);
        if ($issued['status'] !== 'ready') {
            return ['status' => 'inaccessible'];
        }

        return DB::transaction(function () use ($actor, $tenderId, $input): array {
            $package = $this->bids->packageForUpdate($tenderId);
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
            $fingerprint = hash('sha256', json_encode([
                'tender_id' => $tenderId, 'actor_id' => $actor->id, 'expected_concurrency_version' => $input['expected_concurrency_version'],
                'business_version' => $input['business_version'], 'technical_file_version_id' => $input['technical_file_version_id'],
                'financial_envelope_id' => $input['financial_envelope_id'],
            ], JSON_THROW_ON_ERROR));
            $prior = $this->bids->commandForUpdate($input['command_id']);
            if ($prior !== null) {
                return $prior['submitted_by_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->receipt($prior)]
                    : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version']
                || (int) $package['business_version'] !== $input['business_version']) {
                return ['status' => 'stale'];
            }
            $registration = DB::table('tender_registrations')->where('tender_package_id', $tenderId)
                ->where('company_id', $actor->company_id)->where('state', 'registered')->lockForUpdate()->first();
            if ($registration === null) {
                return ['status' => 'inaccessible'];
            }
            $latestQualification = DB::table('tender_prequalification_attempts as attempt')
                ->leftJoin('tender_prequalification_decisions as decision', 'decision.attempt_id', '=', 'attempt.id')
                ->where('attempt.registration_id', $registration->id)
                ->orderByDesc('attempt.attempt_number')->lockForUpdate()
                ->first(['attempt.status', 'attempt.package_business_version', 'attempt.registration_business_version', 'decision.decision']);
            if ($latestQualification === null || $latestQualification->status !== 'submitted' || $latestQualification->decision !== 'Pass'
                || (int) $latestQualification->package_business_version !== (int) $package['business_version']
                || (int) $latestQualification->registration_business_version !== (int) $registration->business_version) {
                return ['status' => 'qualification-not-current'];
            }
            if ($this->bids->bidForCompanyForUpdate($tenderId, $actor->company_id) !== null) {
                return ['status' => 'already-submitted'];
            }
            $configuration = DB::table('tender_prequalification_configurations')->where('tender_package_id', $tenderId)->lockForUpdate()->first(['bid_deadline']);
            if ($configuration === null || now()->greaterThanOrEqualTo($configuration->bid_deadline)) {
                return ['status' => 'window-closed'];
            }
            $unacknowledged = DB::table('tender_addenda as addendum')
                ->where('addendum.tender_package_id', $tenderId)
                ->whereNotExists(static fn ($query) => $query->selectRaw('1')->from('tender_addendum_acknowledgements as acknowledgement')
                    ->whereColumn('acknowledgement.addendum_id', 'addendum.id')->where('acknowledgement.company_id', $actor->company_id))
                ->exists();
            if ($unacknowledged) {
                return ['status' => 'addenda-unacknowledged'];
            }
            $fileVersionIds = [$input['technical_file_version_id']];
            $pins = $this->bids->bidEvidenceForCompany($tenderId, $package['project_id'], $actor->company_id, $fileVersionIds);
            $draft = $this->bids->draftForCompanyForUpdate($tenderId, $actor->company_id);
            $draftEvidence = $draft === null ? [] : $this->bids->draftEvidenceForUpdate($draft['id']);
            $financialEnvelope = $draft === null ? null : $this->bids->financialEnvelopeForDraftForUpdate($draft['id']);
            if (count($pins) !== 1 || $draft === null || $draft['status'] !== 'open'
                || ($draftEvidence['technical']['file_version_id'] ?? null) !== $input['technical_file_version_id']
                || $financialEnvelope === null || $financialEnvelope['id'] !== $input['financial_envelope_id']
                || $financialEnvelope['tender_package_id'] !== $tenderId || $financialEnvelope['project_id'] !== $package['project_id']
                || $financialEnvelope['company_id'] !== $actor->company_id || $financialEnvelope['registration_id'] !== $registration->id) {
                return ['status' => 'evidence-invalid'];
            }

            return ['status' => 'submitted', 'record' => $this->bids->record([
                'command_id' => $input['command_id'], 'fingerprint' => $fingerprint, 'tender_id' => $tenderId,
                'project_id' => $package['project_id'], 'company_id' => $actor->company_id, 'actor_id' => $actor->id,
                'package_business_version' => (int) $package['business_version'], 'registration_id' => $registration->id,
                'role_reference' => $roles[0],
            ], [
                'draft_id' => $draft['id'],
                'technical_file_version_id' => $input['technical_file_version_id'],
                'financial_envelope_id' => $input['financial_envelope_id'], 'pins' => $pins,
            ])];
        });
    }

    /** @param array<string,mixed> $row
     * @return array<string,mixed>
     */
    private function receipt(array $row): array
    {
        return ['record_type' => 'tender.bid', 'record_id' => $row['id'], 'business_version' => (int) $row['business_version'], 'server_received_at' => now()->parse($row['server_received_at'])->toISOString()];
    }
}
