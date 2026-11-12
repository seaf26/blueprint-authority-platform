<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderBidderClarificationRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

final readonly class SubmitTenderCommitteeClarificationResponse
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderBidderClarificationRepository $clarifications,
    ) {}

    /** @param array{response_text:string} $input
     * @return array<string,mixed>
     */
    public function execute(User $user, string $tenderId, string $requestId, string $commandId, array $input): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        return DB::transaction(function () use ($user, $actor, $tenderId, $requestId, $commandId, $input): array {
            $currentActor = $this->authority->customerAccountFor($user);
            if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                || ! in_array('Contractor', $currentActor->company->company_types, true)) {
                return ['status' => 'denied'];
            }
            $actor = $currentActor;

            $request = $this->clarifications->requestByIdForUpdate($tenderId, $requestId);
            if ($request === null || $request['bidder_company_id'] !== $actor->company_id) {
                return ['status' => 'inaccessible'];
            }

            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.clarification.submit',
                ScopedGrantScope::tender($request['project_id'], $tenderId),
                AppointmentRequirement::None,
                now(),
                ['contractor-estimator'],
                phase: 'Tender',
                recordState: 'published',
            ));
            if ($roles === []) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode([
                'tender_id' => $tenderId,
                'request_id' => $requestId,
                'responder_account_id' => $actor->id,
                'response_text' => $input['response_text'],
            ], JSON_THROW_ON_ERROR));
            $prior = $this->clarifications->responseByCommandForUpdate($tenderId, $commandId);
            if ($prior !== null) {
                return $prior['responder_customer_account_id'] === $actor->id
                    && hash_equals($prior['command_fingerprint'], $fingerprint)
                    ? ['status' => 'replayed', 'record' => $this->responseRecord($prior)]
                    : ['status' => 'retry-conflict'];
            }

            if ($request['response_deadline'] !== null && Carbon::parse($request['response_deadline'])->lessThanOrEqualTo(now())) {
                return ['status' => 'window-closed'];
            }

            $record = $this->clarifications->createPortalResponse([
                'tender_id' => $tenderId,
                'project_id' => $request['project_id'],
                'bidder_company_id' => $actor->company_id,
                'actor_id' => $actor->id,
                'role_reference' => $roles[0],
                'command_id' => $commandId,
                'fingerprint' => $fingerprint,
                'response_number' => $this->clarifications->nextResponseNumberForUpdate($requestId),
                'request' => $request,
                'response_text' => $input['response_text'],
            ]);

            return ['status' => 'submitted', 'record' => $record];
        }, 3);
    }

    /** @param array<string,mixed> $response
     * @return array<string,mixed>
     */
    private function responseRecord(array $response): array
    {
        return [
            'status' => 'submitted',
            'response_id' => $response['id'],
            'request_id' => $response['request_id'],
            'tender_id' => $response['tender_package_id'],
            'bid_id' => $response['sealed_bid_id'],
            'bid_version' => (int) $response['bid_business_version'],
            'package_version' => (int) $response['package_business_version'],
            'response_number' => (int) $response['response_number'],
            'response_text' => $response['response_text'],
            'submitted_at' => Carbon::parse($response['submitted_at'])->toISOString(),
        ];
    }
}
