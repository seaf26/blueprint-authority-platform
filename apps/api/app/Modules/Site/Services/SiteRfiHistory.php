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
use App\Modules\Site\Repositories\Contracts\SiteRfiRepository;

/** Lists only the current Contractor account's own Site RFI questions and any formal Design answer. */
final readonly class SiteRfiHistory
{
    /** @var list<string> */
    private const ROLES = ['contractor-site-engineer'];

    /** @var list<string> */
    private const VISIBLE_STATES = ['submitted', 'routed', 'answered'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private SiteContractSourceReader $contracts,
        private SiteRfiRepository $rfis,
        private FileVersionRepository $fileVersions,
    ) {}

    /** @return array{status:string,items:list<array<string,mixed>>} */
    public function list(User $user, string $contractId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($actor === null || $contract === null || $contract->state !== 'Active') {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $scope = ScopedGrantScope::contract($contract->projectId, $contract->id);
        $readableStates = array_values(array_filter(self::VISIBLE_STATES, fn (string $state): bool => $this->access->allows(new ScopedAccessRequest($actor->id, 'site.rfi.read', $scope, AppointmentRequirement::None, now(), self::ROLES, phase: 'Execution', recordState: $state))));
        if ($readableStates === []) {
            return ['status' => 'inaccessible', 'items' => []];
        }

        $items = [];
        foreach ($this->rfis->forSubmitterInContract($contract->projectId, $contract->id, $actor->id) as $rfi) {
            if (! in_array($rfi->state, $readableStates, true)) {
                continue;
            }
            $drawingRefs = json_decode((string) $rfi->drawing_refs, true);
            if (! is_array($drawingRefs)) {
                continue;
            }
            $answer = $rfi->state === 'answered' ? $this->rfis->answer($rfi->id) : null;
            if ($rfi->state === 'answered' && $answer === null) {
                continue;
            }
            $questionAttachments = $this->attachments($rfi->attachment_refs, $contract->projectId, $contract->id, $rfi->submitted_by_company_id, 'site-rfi-question', $rfi->id, 1);
            $answerAttachments = $answer === null ? [] : $this->attachments($answer->attachment_refs, $contract->projectId, $contract->id, $answer->responded_by_company_id, 'site-rfi-answer', $answer->id, (int) $answer->business_version);
            $requiresReinspection = $answer !== null && (bool) $answer->requires_reinspection;
            $followUpInspection = $requiresReinspection ? $this->rfis->submittedInspectionForAnswer($answer->id, (int) $answer->business_version, $contract->projectId, $contract->id, $actor->id) : null;
            $items[] = [
                'id' => $rfi->id,
                'businessVersion' => (int) $rfi->business_version,
                'state' => $rfi->state,
                'subject' => $rfi->subject,
                'question' => $rfi->question,
                'drawingRefs' => array_values($drawingRefs),
                'attachments' => $questionAttachments,
                'submittedAt' => (string) $rfi->submitted_at,
                'answer' => $answer === null ? null : [
                    'answerRef' => ['recordType' => 'site-rfi-answer', 'recordId' => $answer->id, 'businessVersion' => (int) $answer->business_version],
                    'text' => $answer->answer,
                    'requiresReinspection' => $requiresReinspection,
                    'reinspectionStatus' => $requiresReinspection ? ($followUpInspection === null ? 'required' : 'request-submitted') : 'not-required',
                    'followUpInspectionRef' => $followUpInspection === null ? null : ['recordType' => 'inspection-request', 'recordId' => $followUpInspection->id, 'businessVersion' => (int) $followUpInspection->business_version],
                    'designRevisionRef' => ['recordType' => 'design-drawing-revision', 'recordId' => $answer->design_revision_id, 'businessVersion' => (int) $answer->design_revision_business_version],
                    'issuedAt' => (string) $answer->issued_at,
                    'attachments' => $answerAttachments,
                ],
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return list<array{fileVersionId:string,filename:string}> */
    private function attachments(mixed $json, string $projectId, string $contractId, string $companyId, string $ownerType, string $ownerId, int $businessVersion): array
    {
        $refs = json_decode((string) $json, true);
        if (! is_array($refs)) {
            return [];
        }
        $attachments = [];
        foreach ($refs as $ref) {
            $id = is_array($ref) ? ($ref['fileVersionId'] ?? null) : null;
            if (! is_string($id)) {
                continue;
            }
            $metadata = $this->fileVersions->findOriginalVersionForOwner($id, $projectId, $companyId, $ownerType, $ownerId, $businessVersion, $contractId);
            if ($metadata !== null) {
                $attachments[] = ['fileVersionId' => $metadata->id, 'filename' => $metadata->filename];
            }
        }

        return $attachments;
    }
}
