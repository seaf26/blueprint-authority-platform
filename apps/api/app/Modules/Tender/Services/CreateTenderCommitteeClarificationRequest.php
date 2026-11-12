<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Contracts\TenderClarificationEmailGateway;
use App\Modules\Tender\Contracts\TenderClarificationMessage;
use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class CreateTenderCommitteeClarificationRequest
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private TenderBidderClarificationRepository $clarifications, private TenderClarificationEmailGateway $gateway) {}

    /** @param array{command_id:string,expected_concurrency_version:int,business_version:int,bid_version:int,recipient:string,content:string,confirm_dispatch:bool,response_deadline?:string|null} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, string $bidId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || (! OwnerTenderCompanyType::accepts($actor->company->company_types)
            && ! in_array('Consultant', $actor->company->company_types, true)) || ! $input['confirm_dispatch']) {
            return ['status' => 'invalid'];
        }
        $outcome = DB::transaction(function () use ($user, $actor, $tenderId, $bidId, $commandId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || (! OwnerTenderCompanyType::accepts($currentActor->company->company_types)
                    && ! in_array('Consultant', $currentActor->company->company_types, true))) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $package = $this->clarifications->packageForUpdate($tenderId);
            if ($package === null || $package['state'] !== 'published') {
                return ['status' => 'inaccessible'];
            }
            $scope = ScopedGrantScope::tender($package['project_id'], $tenderId);
            $roles = $package['owner_company_id'] === $actor->company_id
                ? $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.clarification.request', $scope, AppointmentRequirement::None, now(), ['owner-procurement-manager'], phase: 'Tender', recordState: 'published'))
                : [];
            if ($roles === []) {
                $configuration = DB::table('tender_evaluation_configurations')->where('tender_package_id', $tenderId)
                    ->where('package_business_version', $package['business_version'])->orderByDesc('business_version')->first();
                $isAssignedCommitteeMember = $configuration !== null
                    && DB::table('tender_evaluation_committee_members')->where('configuration_id', $configuration->id)->where('customer_account_id', $actor->id)->exists();
                $roles = $isAssignedCommitteeMember
                    ? $this->access->authorizedRoleIds(new ScopedAccessRequest($actor->id, 'tender.evaluation.score', $scope, AppointmentRequirement::None, now(), ['owner-technical-evaluator', 'owner-tender-committee-chair', 'owner-tender-committee-member', 'design-project-director'], phase: 'Tender', recordState: 'published'))
                    : [];
            }
            if ($roles === []) {
                return ['status' => 'denied'];
            }
            $fingerprint = hash('sha256', json_encode(['tender_id' => $tenderId, 'bid_id' => $bidId, 'actor_id' => $actor->id, 'input' => $input], JSON_THROW_ON_ERROR));
            $prior = $this->clarifications->requestByCommandForUpdate($commandId);
            if ($prior !== null) {
                return $prior['confirmed_by_customer_account_id'] === $actor->id && hash_equals($prior['command_fingerprint'], $fingerprint) ? ['status' => 'replayed', 'record' => $this->record($prior)] : ['status' => 'retry-conflict'];
            }
            if ((int) $package['record_version'] !== $input['expected_concurrency_version'] || (int) $package['business_version'] !== $input['business_version']) {
                return ['status' => 'stale'];
            }
            $bid = $this->clarifications->eligibleBidForUpdate($tenderId, $bidId);
            if ($bid === null || (int) $bid['business_version'] !== $input['bid_version']) {
                return ['status' => 'bid-ineligible'];
            }
            if (! $this->clarifications->recipientIsAuthorized($bid['company_id'], $input['recipient'])) {
                return ['status' => 'recipient-unauthorized'];
            }
            $deadline = isset($input['response_deadline']) ? Carbon::parse($input['response_deadline']) : null;
            if ($deadline !== null && $deadline->lessThanOrEqualTo(now())) {
                return ['status' => 'invalid'];
            }
            $record = $this->clarifications->createRequest(['command_id' => $commandId, 'fingerprint' => $fingerprint, 'tender_id' => $tenderId, 'project_id' => $package['project_id'], 'package_business_version' => (int) $package['business_version'], 'bid_id' => $bidId, 'bidder_company_id' => $bid['company_id'], 'bid_version' => (int) $bid['business_version'], 'recipient' => $input['recipient'], 'content' => $input['content'], 'actor_id' => $actor->id, 'role_reference' => $roles[0], 'correlation_token' => bin2hex(random_bytes(32)), 'response_deadline' => $deadline]);
            $this->gateway->queue(new TenderClarificationMessage($record['recipient'], $record['content'], $record['correlation_token']));

            return ['status' => 'accepted', 'record' => $record];
        });

        return $outcome;
    }

    /**
     * @param  array<string,mixed>  $request
     * @return array<string,mixed>
     */
    private function record(array $request): array
    {
        return ['request_id' => $request['id'], 'tender_id' => $request['tender_package_id'], 'bid_id' => $request['sealed_bid_id'], 'bid_version' => (int) $request['bid_business_version'], 'recipient' => $request['recipient'], 'content' => $request['content'], 'confirmed_by' => $request['confirmed_by_customer_account_id'], 'correlation_token' => $request['correlation_token'], 'response_deadline' => $request['response_deadline']];
    }
}
