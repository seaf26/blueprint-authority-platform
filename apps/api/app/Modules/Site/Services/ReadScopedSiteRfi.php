<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;

final readonly class ReadScopedSiteRfi
{
    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessPolicy $access, private SiteContractSourceReader $contracts, private SiteRfiRepository $rfis) {}

    /** @return array{status:string,rfi?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $contractId, string $rfiId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $rfi = $this->rfis->rfi($rfiId);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $rfi === null || $contract === null || $contract->state !== 'Active' || $contract->projectId !== $projectId || $rfi->project_id !== $projectId || $rfi->contract_id !== $contractId) {
            return ['status' => 'inaccessible'];
        } $scope = ScopedGrantScope::contract($projectId, $contractId);
        $contractor = $rfi->submitted_by_customer_account_id === $actor->id && $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.read', $scope, AppointmentRequirement::None, now(), ['contractor-site-engineer'], phase: 'Execution', recordState: $rfi->state));
        $assigned = in_array($actor->id, array_map(static fn (object $route): string => $route->assigned_to_customer_account_id, $this->rfis->routes($rfiId)), true) && $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.read', $scope, AppointmentRequirement::Execution, now(), ['execution-site-engineer', 'execution-resident-engineer'], phase: 'Execution', recordState: $rfi->state));
        $design = $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.read', ScopedGrantScope::project($projectId), AppointmentRequirement::Design, now(), ['consultant-discipline-engineer'], phase: 'Execution', recordState: $rfi->state));
        if (! $contractor && ! $assigned && ! $design) {
            return ['status' => 'inaccessible'];
        } $answer = $this->rfis->answer($rfiId);

        return ['status' => 'ready', 'rfi' => ['ref' => ['recordType' => 'site-rfi', 'recordId' => $rfi->id, 'businessVersion' => (int) $rfi->business_version], 'scope' => ['projectId' => $rfi->project_id, 'contractId' => $rfi->contract_id], 'subject' => $rfi->subject, 'question' => $rfi->question, 'drawingRefs' => json_decode($rfi->drawing_refs, true, 512, JSON_THROW_ON_ERROR), 'attachmentRefs' => json_decode($rfi->attachment_refs, true, 512, JSON_THROW_ON_ERROR), 'state' => $rfi->state, 'answer' => $answer === null ? null : ['ref' => ['recordType' => 'site-rfi-answer', 'recordId' => $answer->id, 'businessVersion' => (int) $answer->business_version], 'answer' => $answer->answer, 'drawingRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $answer->design_revision_id, 'businessVersion' => (int) $answer->design_revision_business_version], 'attachmentRefs' => json_decode($answer->attachment_refs, true, 512, JSON_THROW_ON_ERROR)]]];
    }
}
