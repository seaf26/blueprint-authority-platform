<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;

/** Lists submitted Site drawings only for a currently appointed, authorized Consultant reviewer. */
final readonly class SiteContractorDrawingReviewQueue
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designs,
        private SiteContractorDrawingRepository $drawings,
        private SiteContractorDrawingReviewQueueProjectionCache $projections,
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

        $at = now();
        $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, $at);
        if ($appointmentId === null) {
            return ['status' => 'inaccessible', 'items' => []];
        }
        $activeGrants = $this->grants->activeForCustomerAccountAt($account->id, $at);
        $grantFingerprint = $this->grantFingerprint($activeGrants->all(), $appointmentId);
        $candidateIds = $this->projections->get(
            $account->id,
            $account->company_id,
            $contract->projectId,
            $contract->id,
            $contract->businessVersion,
            $grantFingerprint,
        );
        if ($candidateIds === null) {
            $drawings = $this->drawings->submittedForReviewForContract($contract->id, $contract->businessVersion);
            $candidateIds = array_values(array_unique(array_map(static fn (object $drawing): string => (string) $drawing->id, $drawings)));
            $this->projections->put(
                $account->id,
                $account->company_id,
                $contract->projectId,
                $contract->id,
                $contract->businessVersion,
                $grantFingerprint,
                $candidateIds,
            );
        } else {
            $drawings = $this->drawings->submittedForReviewForContractByIds($contract->id, $contract->businessVersion, $candidateIds);
        }

        $items = [];
        $authorized = false;
        foreach ($drawings as $drawing) {
            $allowed = $this->access->allows(new ScopedAccessRequest($account->id, 'site.drawing.review', ScopedGrantScope::contract($contract->projectId, $contract->id), AppointmentRequirement::Execution, now(), ['execution-site-engineer'], phase: 'Execution', discipline: $drawing->discipline, recordState: 'submitted'));
            $authorized = $authorized || $allowed;
            if (! $allowed || $drawing->project_id !== $contract->projectId || $drawing->contractor_company_id !== $contract->awardedCompanyId
                || $this->designs->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id) === null) {
                continue;
            }
            $items[] = ['ref' => ['recordType' => 'shop-drawing', 'recordId' => $drawing->id, 'businessVersion' => (int) $drawing->business_version], 'discipline' => $drawing->discipline, 'drawingNumber' => $drawing->drawing_number, 'title' => $drawing->title, 'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $drawing->design_revision_id, 'businessVersion' => (int) $drawing->design_revision_business_version]];
        }

        return $authorized ? ['status' => 'ready', 'items' => $items] : ['status' => 'inaccessible', 'items' => []];
    }

    /** @param list<ScopedAccessGrant> $grants */
    private function grantFingerprint(array $grants, string $appointmentId): string
    {
        $facts = [];
        foreach ($grants as $grant) {
            $facts[] = [
                'id' => $grant->id,
                'grant_version' => (int) $grant->grant_version,
                'record_version' => (int) $grant->record_version,
                'company_id' => $grant->company_id,
                'scope' => [$grant->scope_kind, $grant->scope_company_id, $grant->scope_project_id, $grant->scope_tender_id, $grant->scope_contract_id],
                'role_id' => $grant->role_id,
                'permission_ids' => $grant->permission_ids,
                'context' => $grant->context,
                'restrictions' => $grant->restrictions,
                'effective_from' => $grant->effective_from,
                'effective_until' => $grant->effective_until,
            ];
        }
        usort($facts, static fn (array $left, array $right): int => $left['id'] <=> $right['id']);

        return hash('sha256', json_encode(['appointment_id' => $appointmentId, 'grants' => $facts], JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
    }
}
