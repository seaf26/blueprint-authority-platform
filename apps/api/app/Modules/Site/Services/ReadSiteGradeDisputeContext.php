<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteInspectionRepository;

/** Returns only the exact Contractor-owned facts needed to submit a Grade C/D dispute. */
final readonly class ReadSiteGradeDisputeContext
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private FileVersionRepository $fileVersions,
        private SiteInspectionRepository $inspections,
    ) {}

    /** @return array{status:string,context?:array<string,mixed>} */
    public function read(User $user, string $projectId, string $contractId, string $inspectionId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $inspection = $this->inspections->inspection($inspectionId);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $inspection === null || $contract === null || $contract->projectId !== $projectId
            || $inspection->project_id !== $projectId || $inspection->contract_id !== $contractId
            || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || (int) $inspection->contract_business_version !== $contract->businessVersion
            || $account->company_id !== $contract->awardedCompanyId
            || ! $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.ir.dispute',
                ScopedGrantScope::contract($projectId, $contractId),
                AppointmentRequirement::None,
                now(),
                self::ROLES,
                phase: 'Execution',
                discipline: $inspection->discipline,
                recordState: $inspection->state,
            ))) {
            return ['status' => 'inaccessible'];
        }

        $decision = $this->decision($inspection);
        $evidenceFileVersionIds = $this->contractorEvidence($inspection, $contract->awardedCompanyId);
        if ($decision === null || $evidenceFileVersionIds === null) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'context' => [
            'ref' => $this->ref('inspection-request', $inspection->id, (int) $inspection->business_version),
            'scope' => ['projectId' => $projectId, 'contractId' => $contractId],
            'discipline' => $inspection->discipline,
            'state' => $inspection->state,
            'decision' => [
                'ref' => $this->ref('inspection-grade', $decision['record']->id, (int) $decision['record']->business_version),
                'grade' => $decision['grade'],
                'reason' => $decision['record']->reason,
            ],
            'evidenceFileVersionIds' => $evidenceFileVersionIds,
        ]];
    }

    /** @return array{record:object,grade:string}|null */
    private function decision(object $inspection): ?array
    {
        $gradeC = $this->inspections->gradeCDecisionForInspection($inspection->id);
        $gradeD = $this->inspections->gradeDDecisionForInspection($inspection->id);
        if (($gradeC === null) === ($gradeD === null)) {
            return null;
        }
        $decision = $gradeC ?? $gradeD;
        if (($gradeC !== null && $inspection->state !== 'correction-required')
            || ($gradeD !== null && $inspection->state !== 'rejected')
            || $decision->inspection_request_id !== $inspection->id
            || $decision->project_id !== $inspection->project_id
            || $decision->contract_id !== $inspection->contract_id
            || (int) $decision->contract_business_version !== (int) $inspection->contract_business_version
            || $decision->site_contractor_drawing_id !== $inspection->site_contractor_drawing_id
            || (int) $decision->drawing_business_version !== (int) $inspection->drawing_business_version
            || (int) $decision->business_version !== 1
            || ! is_string($decision->reason) || trim($decision->reason) === '') {
            return null;
        }

        return ['record' => $decision, 'grade' => $gradeC === null ? 'D' : 'C'];
    }

    /** @return list<string>|null */
    private function contractorEvidence(object $inspection, string $companyId): ?array
    {
        if ($inspection->evidence_refs === null || $inspection->evidence_refs === '') {
            return [];
        }
        $refs = is_string($inspection->evidence_refs) ? json_decode($inspection->evidence_refs, true) : $inspection->evidence_refs;
        if (! is_array($refs) || ! array_is_list($refs)) {
            return null;
        }
        $ids = [];
        foreach ($refs as $source) {
            $owner = is_array($source) ? ($source['owningBusinessVersion'] ?? null) : null;
            $fileVersionId = is_array($source) ? ($source['fileVersionId'] ?? null) : null;
            if (! is_string($fileVersionId) || ! is_array($owner)
                || ($owner['recordType'] ?? null) !== 'inspection-request'
                || ($owner['recordId'] ?? null) !== $inspection->id
                || ! is_int($owner['businessVersion'] ?? null) || $owner['businessVersion'] < 1) {
                return null;
            }
            $version = $this->fileVersions->findOriginalVersionForExactOwnerScope(
                $fileVersionId,
                $inspection->project_id,
                $companyId,
                $inspection->contract_id,
                'inspection-request',
                $inspection->id,
                $owner['businessVersion'],
            );
            if ($version === null || ! hash_equals($this->canonicalJson($source), $this->canonicalJson($version->evidenceRef))) {
                return null;
            }
            $ids[] = $fileVersionId;
        }

        return array_values(array_unique($ids));
    }

    /** @param array<array-key,mixed> $value */
    private function canonicalJson(array $value): string
    {
        return json_encode($this->sortKeys($value), JSON_THROW_ON_ERROR);
    }

    /** @param array<array-key,mixed> $value
     * @return array<array-key,mixed>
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

    /** @return array{recordType:string,recordId:string,businessVersion:int} */
    private function ref(string $type, string $id, int $version): array
    {
        return ['recordType' => $type, 'recordId' => $id, 'businessVersion' => $version];
    }
}
