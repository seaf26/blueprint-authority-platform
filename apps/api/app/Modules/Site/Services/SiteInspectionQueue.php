<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\DTOs\SiteContractSnapshot;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;

final readonly class SiteInspectionQueue
{
    /** @var list<string> */
    private const CLAIM_ROLES = ['execution-site-engineer'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designRevisions,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $contract = $this->contracts->contractForSite($contractId);
        $actor = $this->authority->customerAccountFor($user);
        $handover = $contract === null ? null : $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion);
        if ($contract === null || $actor === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $handover === null) {
            // Do not disclose whether an inaccessible Contract exists.
            return ['status' => 'inaccessible', 'items' => []];
        }

        $rows = $this->inspections->openForContract($contract->projectId, $contract->id);

        $items = [];
        foreach ($rows as $row) {
            if (! $this->canClaim($actor->id, $contract, $row->discipline, $row->state)) {
                continue;
            }
            if ($row->contract_id !== $contract->id || $row->project_id !== $contract->projectId
                || (int) $row->contract_business_version !== $contract->businessVersion
                || $handover->handoverId !== $row->handover_id
                || $handover->revisionId !== $row->handover_revision_id
                || $handover->businessVersion !== (int) $row->handover_business_version) {
                continue;
            }

            $item = $this->contracts->workItemForSite($contract->id, $row->contract_work_item_id, $contract->businessVersion);
            if ($item === null || $item->contractBusinessVersion !== (int) $row->contract_business_version
                || $item->sourceFileVersionId !== $contract->termsFileVersionId || $item->discipline !== $row->discipline) {
                continue;
            }
            if (! $this->currentDrawingSourceIsExact($contract, $row)) {
                continue;
            }

            $items[] = [
                'id' => $row->id,
                // The public queue calls a submitted IR an open task; Site's persisted
                // workflow state remains submitted until an engineer wins the claim.
                'state' => 'open',
                'work_item' => [
                    'id' => $row->contract_work_item_id,
                    'code' => $item->itemCode,
                    'description' => $item->description,
                    'discipline' => $item->discipline,
                    'unit' => $item->unit,
                    'contract_location' => $item->location,
                ],
                'location_grid' => $row->location_grid,
                'activity' => $row->activity,
                'inspection_type' => $row->inspection_type,
                'submitted_at' => $row->submitted_at,
                'due_at' => $row->due_at,
                'record_version' => (int) $row->record_version,
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    private function currentDrawingSourceIsExact(SiteContractSnapshot $contract, object $request): bool
    {
        $drawing = $this->inspections->contractorDrawing($request->site_contractor_drawing_id);
        if ($drawing === null || $drawing->id !== $request->site_contractor_drawing_id
            || $drawing->project_id !== $contract->projectId || $drawing->contract_id !== $contract->id
            || $drawing->contractor_company_id !== $contract->awardedCompanyId
            || (int) $drawing->contract_business_version !== $contract->businessVersion
            || $drawing->discipline !== $request->discipline || $drawing->status !== 'approved-for-field'
            || (int) $drawing->business_version !== (int) $request->drawing_business_version) {
            return false;
        }

        $design = $this->designRevisions->findCurrentApproved(
            $contract->projectId,
            $drawing->design_drawing_id,
            $drawing->design_revision_id,
            (int) $drawing->design_revision_business_version,
            $drawing->design_file_version_id,
        );
        if ($design === null || $design->discipline !== $drawing->discipline) {
            return false;
        }

        $evidence = is_string($drawing->evidence_ref) ? json_decode($drawing->evidence_ref, true) : $drawing->evidence_ref;
        $owner = is_array($evidence) ? ($evidence['owningBusinessVersion'] ?? null) : null;
        $evidenceBusinessVersion = is_array($owner) ? ($owner['businessVersion'] ?? null) : null;
        if (! is_int($evidenceBusinessVersion) || $evidenceBusinessVersion < 1) {
            return false;
        }

        $version = $this->fileVersions->findOriginalVersionForOwner(
            $drawing->file_version_id,
            $contract->projectId,
            $contract->awardedCompanyId,
            'shop-drawing',
            $drawing->id,
            $evidenceBusinessVersion,
            $contract->id,
        );
        if ($version === null || $version->id !== $drawing->file_version_id || $version->uploaderCompanyId !== $contract->awardedCompanyId) {
            return false;
        }

        $resolved = $version->evidenceRef;
        $scope = $resolved['scope'] ?? null;
        $resolvedOwner = $resolved['owningBusinessVersion'] ?? null;
        if (! is_array($scope) || ! is_array($resolvedOwner)
            || ($scope['projectId'] ?? null) !== $contract->projectId
            || ($scope['companyId'] ?? null) !== $contract->awardedCompanyId
            || ($scope['contractId'] ?? null) !== $contract->id
            || ($resolvedOwner['recordType'] ?? null) !== 'shop-drawing'
            || ($resolvedOwner['recordId'] ?? null) !== $drawing->id
            || (int) ($resolvedOwner['businessVersion'] ?? 0) !== $evidenceBusinessVersion) {
            return false;
        }

        return $this->sameEvidence($evidence, $resolved);
    }

    /**
     * @param  array<mixed>  $right
     */
    private function sameEvidence(mixed $left, array $right): bool
    {
        if (is_string($left)) {
            $left = json_decode($left, true);
        }
        if (! is_array($left)) {
            return false;
        }

        return hash_equals(
            hash('sha256', json_encode($this->sortKeys($left), JSON_THROW_ON_ERROR)),
            hash('sha256', json_encode($this->sortKeys($right), JSON_THROW_ON_ERROR)),
        );
    }

    /**
     * @param  array<mixed>  $value
     * @return array<mixed>
     */
    private function sortKeys(array $value): array
    {
        foreach ($value as &$item) {
            if (is_array($item)) {
                $item = $this->sortKeys($item);
            }
        }
        unset($item);
        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    private function canClaim(string $accountId, SiteContractSnapshot $contract, string $discipline, string $state): bool
    {
        return $contract->state === 'Active'
            && $contract->siteActivation === 'Available'
            && $this->access->allows(new ScopedAccessRequest(
                $accountId,
                'site.ir.claim',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                self::CLAIM_ROLES,
                phase: 'Execution',
                discipline: $discipline,
                recordState: $state,
            ));
    }
}
