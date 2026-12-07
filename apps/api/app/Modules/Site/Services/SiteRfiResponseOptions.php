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
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;

/** Lists routed questions and the exact Design source they may be answered against. */
final readonly class SiteRfiResponseOptions
{
    /** @var list<string> */
    private const RESPONDER_ROLES = ['consultant-discipline-engineer'];

    /** @var list<string> */
    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private ApprovedDesignRevisionReader $designRevisions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $hasAnyResponseGrant = false;
        foreach (self::DISCIPLINES as $discipline) {
            $hasAnyResponseGrant = $hasAnyResponseGrant || $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.rfi.respond',
                ScopedGrantScope::project($contract->projectId),
                AppointmentRequirement::Design,
                now(),
                self::RESPONDER_ROLES,
                phase: 'Execution',
                discipline: $discipline,
                recordState: 'routed',
            ));
        }
        if (! $hasAnyResponseGrant) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->rfis->routedForContract($contract->projectId, $contract->id) as $rfi) {
            $drawingRefs = json_decode((string) $rfi->drawing_refs, true);
            if (! is_array($drawingRefs) || count($drawingRefs) !== 1 || ! is_array($drawingRefs[0])
                || ($drawingRefs[0]['recordType'] ?? null) !== 'shop-drawing' || ! is_string($drawingRefs[0]['recordId'] ?? null)
                || ! is_int($drawingRefs[0]['businessVersion'] ?? null)) {
                continue;
            }
            $routes = $this->rfis->routes($rfi->id);
            $drawing = $this->rfis->contractorDrawing($drawingRefs[0]['recordId']);
            if ($routes === [] || $drawing === null || $drawing->project_id !== $contract->projectId || $drawing->contract_id !== $contract->id
                || $drawing->contractor_company_id !== $contract->awardedCompanyId || $drawing->discipline === null) {
                continue;
            }
            if (! $this->access->allows(new ScopedAccessRequest(
                $actor->id,
                'site.rfi.respond',
                ScopedGrantScope::project($contract->projectId),
                AppointmentRequirement::Design,
                now(),
                self::RESPONDER_ROLES,
                phase: 'Execution',
                discipline: $drawing->discipline,
                recordState: 'routed',
            ))) {
                continue;
            }

            $design = $this->designRevisions->findCurrentApproved(
                $contract->projectId,
                $drawing->design_drawing_id,
                $drawing->design_revision_id,
                (int) $drawing->design_revision_business_version,
                $drawing->design_file_version_id,
            );
            $sourceIsCurrent = $drawing->status === 'approved-for-field'
                && (int) $drawing->contract_business_version === $contract->businessVersion
                && (int) $drawing->business_version === $drawingRefs[0]['businessVersion']
                && $design !== null && SiteDisciplineMap::covers($design->discipline, $drawing->discipline);

            $items[] = [
                'id' => $rfi->id,
                'state' => 'routed',
                'businessVersion' => (int) $rfi->business_version,
                'subject' => $rfi->subject,
                'question' => $rfi->question,
                'submittedAt' => (string) $rfi->submitted_at,
                'designRevisionRef' => [
                    'recordType' => 'design-drawing-revision',
                    'recordId' => $drawing->design_revision_id,
                    'businessVersion' => (int) $drawing->design_revision_business_version,
                ],
                'discipline' => $drawing->discipline,
                'canAnswer' => $sourceIsCurrent,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }
}
