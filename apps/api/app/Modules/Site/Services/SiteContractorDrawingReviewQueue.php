<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\Design\Repositories\Contracts\ApprovedDesignRevisionReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Site\Repositories\Contracts\SiteContractorDrawingRepository;
use Illuminate\Support\Carbon;

/** Lists submitted Site drawings only for a currently appointed, authorized Consultant reviewer. */
final readonly class SiteContractorDrawingReviewQueue
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private ScopedAccessGrantRepository $grants,
        private SiteContractSourceReader $contracts,
        private ApprovedDesignRevisionReader $designs,
        private FileVersionRepository $fileVersions,
        private SiteContractorDrawingRepository $drawings,
        private SiteContractorDrawingReviewQueueProjectionCache $projections,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>,submittedDisputes:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active' || $contract->siteActivation !== 'Available'
            || $this->contracts->completedCurrentHandoverForSite($contract->id, $contract->businessVersion) === null) {
            return ['status' => 'inaccessible', 'items' => [], 'submittedDisputes' => []];
        }

        $at = now();
        $appointmentId = $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, $at);
        if ($appointmentId === null) {
            return ['status' => 'inaccessible', 'items' => [], 'submittedDisputes' => []];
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
                || $this->designs->findCurrentApproved($contract->projectId, $drawing->design_drawing_id, $drawing->design_revision_id, (int) $drawing->design_revision_business_version, $drawing->design_file_version_id) === null
                || ! $this->submissionEvidenceIsExact($drawing, $contract->projectId, $contract->id, $contract->awardedCompanyId)) {
                continue;
            }
            $items[] = ['ref' => ['recordType' => 'shop-drawing', 'recordId' => $drawing->id, 'businessVersion' => (int) $drawing->business_version], 'discipline' => $drawing->discipline, 'drawingNumber' => $drawing->drawing_number, 'title' => $drawing->title, 'sourceFileVersionId' => (string) $drawing->file_version_id, 'submittedAt' => Carbon::parse($drawing->submitted_at)->toISOString(), 'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $drawing->design_revision_id, 'businessVersion' => (int) $drawing->design_revision_business_version]];
        }

        $submittedDisputes = [];
        $negativeHistory = $this->drawings->negativeReviewHistoryForContract($contract->id, $contract->businessVersion, $contract->awardedCompanyId);
        foreach ($this->drawings->submittedDisputesForContract($contract->id, $contract->businessVersion) as $dispute) {
            $allowed = $this->access->allows(new ScopedAccessRequest(
                $account->id,
                'site.drawing.review',
                ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution,
                now(),
                ['execution-site-engineer'],
                phase: 'Execution',
                discipline: $dispute->discipline,
                recordState: $dispute->decision,
            ));
            $authorized = $authorized || $allowed;
            if (! $allowed || $dispute->project_id !== $contract->projectId
                || $dispute->contract_id !== $contract->id
                || $dispute->submitted_by_company_id !== $contract->awardedCompanyId
                || $dispute->consultant_company_id !== $account->company_id
                || (int) $dispute->review_business_version !== (int) $dispute->current_review_business_version
                || (int) $dispute->current_drawing_business_version !== (int) $dispute->submitted_business_version + 1
                || ! $this->designs->findCurrentApproved($contract->projectId, $dispute->design_drawing_id, $dispute->design_revision_id, (int) $dispute->design_revision_business_version, $dispute->design_file_version_id)) {
                continue;
            }
            $evidenceFileVersionIds = $this->disputeEvidenceFileVersionIds($dispute, $negativeHistory, $contract->projectId, $contract->id, $contract->awardedCompanyId);
            if ($evidenceFileVersionIds === null) {
                continue;
            }
            $submittedDisputes[] = [
                'disputeRef' => ['recordType' => 'site-contractor-drawing-dispute', 'recordId' => (string) $dispute->dispute_id, 'businessVersion' => (int) $dispute->dispute_business_version],
                'drawingRef' => ['recordType' => 'shop-drawing', 'recordId' => (string) $dispute->drawing_id, 'businessVersion' => (int) $dispute->current_drawing_business_version],
                'reviewRef' => ['recordType' => 'site-contractor-drawing-review', 'recordId' => (string) $dispute->review_id, 'businessVersion' => (int) $dispute->review_business_version],
                'decision' => (string) $dispute->decision,
                'discipline' => (string) $dispute->discipline,
                'drawingNumber' => (string) $dispute->drawing_number,
                'title' => (string) $dispute->title,
                'reason' => (string) $dispute->dispute_reason,
                'evidenceFileVersionIds' => $evidenceFileVersionIds,
                'status' => (string) $dispute->dispute_status,
                'submittedAt' => Carbon::parse($dispute->dispute_submitted_at)->toISOString(),
            ];
        }

        return $authorized ? ['status' => 'ready', 'items' => $items, 'submittedDisputes' => $submittedDisputes] : ['status' => 'inaccessible', 'items' => [], 'submittedDisputes' => []];
    }

    /** @param list<object> $negativeHistory
     * @return list<string>|null
     */
    private function disputeEvidenceFileVersionIds(object $dispute, array $negativeHistory, string $projectId, string $contractId, string $companyId): ?array
    {
        try {
            $refs = is_string($dispute->evidence_refs) ? json_decode($dispute->evidence_refs, true, 512, JSON_THROW_ON_ERROR) : $dispute->evidence_refs;
        } catch (\JsonException) {
            return null;
        }
        if (! is_array($refs) || ! array_is_list($refs) || $refs === [] || count($refs) > 20) {
            return null;
        }

        $ids = [];
        foreach ($refs as $ref) {
            $fileVersionId = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;
            if (! is_string($fileVersionId) || ! is_array($owner) || isset($ids[$fileVersionId])) {
                return null;
            }
            $source = null;
            foreach ($negativeHistory as $candidate) {
                if ((string) $candidate->file_version_id === $fileVersionId && (string) $candidate->series_id === (string) $dispute->series_id) {
                    $source = $candidate;
                    break;
                }
            }
            try {
                $sourceRef = $source === null ? null : (is_string($source->evidence_ref) ? json_decode($source->evidence_ref, true, 512, JSON_THROW_ON_ERROR) : $source->evidence_ref);
                $sameReference = is_array($sourceRef) && hash_equals($this->canonicalJson($ref), $this->canonicalJson($sourceRef));
            } catch (\JsonException) {
                return null;
            }
            if ($source === null || ! $sameReference
                || ($owner['recordType'] ?? null) !== 'shop-drawing' || ($owner['recordId'] ?? null) !== (string) $source->drawing_id
                || ($owner['businessVersion'] ?? null) !== (int) $source->drawing_business_version
                || $this->fileVersions->findOriginalVersionForExactOwnerScope(
                    $fileVersionId, $projectId, $companyId, $contractId, 'shop-drawing', (string) $source->drawing_id, (int) $source->drawing_business_version,
                ) === null) {
                return null;
            }
            $ids[$fileVersionId] = true;
        }

        return array_keys($ids);
    }

    /** @param array<string,mixed> $value */
    private function canonicalJson(array $value): string
    {
        $normalize = function (array $item) use (&$normalize): array {
            foreach ($item as &$child) {
                if (is_array($child)) {
                    $child = $normalize($child);
                }
            }
            unset($child);
            if (! array_is_list($item)) {
                ksort($item);
            }

            return $item;
        };

        return json_encode($normalize($value), JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES);
    }

    private function submissionEvidenceIsExact(object $drawing, string $projectId, string $contractId, string $companyId): bool
    {
        $ref = is_string($drawing->evidence_ref ?? null) ? json_decode($drawing->evidence_ref, true) : ($drawing->evidence_ref ?? null);
        $owner = is_array($ref) ? ($ref['owningBusinessVersion'] ?? null) : null;

        return is_array($owner)
            && ($ref['fileVersionId'] ?? null) === (string) $drawing->file_version_id
            && ($owner['recordType'] ?? null) === 'shop-drawing'
            && ($owner['recordId'] ?? null) === (string) $drawing->id
            && ($owner['businessVersion'] ?? null) === (int) $drawing->business_version
            && $this->fileVersions->findOriginalVersionForExactOwnerScope(
                (string) $drawing->file_version_id, $projectId, $companyId, $contractId,
                'shop-drawing', (string) $drawing->id, (int) $drawing->business_version,
            ) !== null;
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
