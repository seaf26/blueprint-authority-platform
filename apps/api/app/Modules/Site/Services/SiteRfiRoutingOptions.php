<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\CustomerAccountRepository;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;

/** Returns only the submitted questions and current eligible recipients in one Contract scope. */
final readonly class SiteRfiRoutingOptions
{
    /** @var list<string> */
    private const CONTROLLER_ROLES = ['consultant-document-controller'];

    /** @var list<string> */
    private const ASSIGNEE_ROLES = ['execution-site-engineer', 'execution-resident-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private ScopedAccessGrantRepository $grants,
        private CustomerAccountRepository $accounts,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,assignableAccounts:list<array{id:string,label:string}>} */
    public function list(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null
            || ! $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.assign', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), self::CONTROLLER_ROLES, phase: 'Execution', recordState: 'submitted'))) {
            return ['status' => 'inaccessible', 'items' => [], 'assignableAccounts' => []];
        }

        $items = [];
        foreach ($this->rfis->submittedForContract($contract->projectId, $contract->id) as $rfi) {
            $drawingRefs = json_decode((string) $rfi->drawing_refs, true);
            $attachmentRefs = json_decode((string) $rfi->attachment_refs, true);
            if (! is_array($drawingRefs) || ! is_array($attachmentRefs)) {
                continue;
            }
            $items[] = [
                'id' => $rfi->id,
                'state' => 'submitted',
                'businessVersion' => (int) $rfi->business_version,
                'subject' => $rfi->subject,
                'question' => $rfi->question,
                'drawingRefs' => array_values($drawingRefs),
                'attachmentCount' => count($attachmentRefs),
                'submittedAt' => (string) $rfi->submitted_at,
            ];
        }

        $assignable = [];
        $candidateIds = $this->grants->activeCandidateCustomerAccountIdsForContractAction($actor->company_id, $contract->projectId, $contract->id, 'site.rfi.receive', self::ASSIGNEE_ROLES, now());
        foreach ($candidateIds as $candidateId) {
            $candidate = $this->accounts->find($candidateId);
            if ($candidate === null || $candidate->status !== 'active' || $candidate->company_id !== $actor->company_id
                || ! $this->access->allows(new ScopedAccessRequest($candidate->id, 'site.rfi.receive', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), self::ASSIGNEE_ROLES, phase: 'Execution', recordState: 'routed'))) {
                continue;
            }
            $assignable[] = ['id' => $candidate->id, 'label' => $candidate->label];
        }

        return ['status' => 'ready', 'items' => $items, 'assignableAccounts' => $assignable];
    }
}
