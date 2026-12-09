<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Contracts\IssuedTenderDocumentsReader;
use App\Modules\Tender\Repositories\Contracts\IssuedTenderDocumentsRepository;
use App\Modules\Tender\Repositories\Contracts\TenderAddendumRepository;
use JsonException;

final readonly class ReadIssuedTenderDocuments implements IssuedTenderDocumentsReader
{
    /** @var list<string> */
    private const ROLES = ['contractor-estimator'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private IssuedTenderDocumentsRepository $documents,
        private TenderAddendumRepository $addenda,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        [$actor, $role] = $this->authorizedActor($user, $tenderId, null);
        if ($actor === null || $role === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'inaccessible'];
        }
        $context = $this->documents->contextForCompany($tenderId, $actor->company_id);
        if ($context === null || $context['package_state'] !== 'published' || $context['registration_state'] !== 'registered'
            || $context['owner_company_id'] === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        [$currentActor, $currentRole] = $this->authorizedActor($user, $tenderId, $context['project_id']);
        if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
            || $currentRole === null || ! $this->hasCurrentPass($context, $actor->company_id)) {
            return ['status' => 'inaccessible'];
        }

        $pins = $this->documents->issuedVersions($tenderId);
        $freezes = $this->decodeRows($this->documents->designFreezes($tenderId), ['discipline', 'design_package_id', 'design_business_version', 'included_revisions']);
        if ($freezes === null || count($freezes) !== 5 || count(array_unique(array_column($freezes, 'discipline'))) !== 5 || $pins === []) {
            return ['status' => 'unavailable'];
        }
        $members = [];
        foreach ($freezes as $freeze) {
            $revisions = $this->decodeList($freeze['included_revisions']);
            if ($revisions === null) {
                return ['status' => 'unavailable'];
            }
            foreach ($revisions as $revision) {
                if (! is_array($revision) || ! is_string($revision['revisionId'] ?? null) || ! is_string($revision['drawingId'] ?? null)
                    || ! is_string($revision['fileVersionId'] ?? null) || ! is_int($revision['businessVersion'] ?? null)) {
                    return ['status' => 'unavailable'];
                }
                $members[$revision['fileVersionId']] = ['freeze' => $freeze, 'revision' => $revision];
            }
        }

        $output = [];
        foreach ($pins as $pin) {
            if ($pin['lifecycle'] !== 'original' || $pin['replaces_file_version_id'] !== null) {
                return ['status' => 'unavailable'];
            }
            // Publishing stores drawing pins as kind "drawing"; readers expose them as "drawings".
            $kind = $pin['kind'] === 'drawing' ? 'drawings' : $pin['kind'];
            $item = ['kind' => $kind, 'file_version_id' => $pin['file_version_id']];
            if ($kind === 'drawings') {
                $sourceRef = $this->decodeObject($pin['source_ref']);
                $member = $members[$pin['file_version_id']] ?? null;
                // The pinned file belongs to the frozen revision. The revision's business version moves on at
                // sign-off and approval after the file is attached, so match the revision itself, not that version.
                if ($sourceRef === null || $member === null || ($sourceRef['recordType'] ?? null) !== 'design-drawing-revision'
                    || ($sourceRef['recordId'] ?? null) !== $member['revision']['revisionId']
                    || (int) ($sourceRef['businessVersion'] ?? 0) > $member['revision']['businessVersion']) {
                    return ['status' => 'unavailable'];
                }
                $revisionCode = $this->documents->revisionCode($context['project_id'], $member['revision']['revisionId']);
                if ($revisionCode === null) {
                    return ['status' => 'unavailable'];
                }
                $item['source'] = [
                    'design_package_id' => $member['freeze']['design_package_id'],
                    'design_package_version' => (int) $member['freeze']['design_business_version'],
                    'drawing_id' => $member['revision']['drawingId'], 'revision_id' => $member['revision']['revisionId'],
                    'revision_code' => $revisionCode, 'revision_version' => (int) $member['revision']['businessVersion'],
                ];
            } elseif (! in_array($pin['kind'], ['boq', 'conditions', 'specifications', 'bidBondRules', 'penaltyRules'], true)) {
                return ['status' => 'unavailable'];
            }
            $output[] = $item;
        }
        $drawingIds = array_column(array_filter($output, static fn (array $item): bool => $item['kind'] === 'drawings'), 'file_version_id');
        if (count($drawingIds) !== count($members) || count(array_unique(array_column($output, 'file_version_id'))) !== count($output)) {
            return ['status' => 'unavailable'];
        }
        foreach (['boq', 'conditions', 'specifications'] as $requiredKind) {
            if (! in_array($requiredKind, array_column($output, 'kind'), true)) {
                return ['status' => 'unavailable'];
            }
        }

        return ['status' => 'ready', 'data' => [
            'package_id' => $tenderId, 'project_id' => $context['project_id'], 'package_business_version' => (int) $context['package_business_version'],
            'package_record_version' => (int) $context['package_record_version'],
            'issued_at' => $context['issued_at'], 'documents' => $output,
            'addenda' => $this->addenda->publishedAddendaForCompany($tenderId, $actor->company_id),
        ]];
    }

    /** @param array<string,mixed> $context */
    private function hasCurrentPass(array $context, string $companyId): bool
    {
        $qualification = $context['qualification'] ?? null;
        if (! is_array($qualification) || $qualification['qualification_decision'] !== 'Pass'
            || $qualification['attempt_status'] !== 'submitted'
            || (int) $qualification['attempt_package_version'] !== (int) $context['package_business_version']
            || (int) $qualification['attempt_registration_version'] !== (int) $context['registration_business_version']) {
            return false;
        }
        $requiredKinds = $this->decodeList($context['required_evidence_kinds']);
        $formats = $this->decodeObject($context['required_evidence_formats']);
        if ($requiredKinds === null || $formats === null || $requiredKinds === []) {
            return false;
        }
        $evidence = $this->documents->attemptEvidence($qualification['attempt_id']);
        $pins = $this->decodeList($qualification['evidence_pins']);
        $decisionEvidence = $this->decodeList($qualification['decision_evidence_refs']);
        if ($pins === null || $decisionEvidence === null || count($evidence) !== count($requiredKinds)) {
            return false;
        }
        $byKind = [];
        foreach ($evidence as $version) {
            if (! is_string($version['evidence_kind'] ?? null) || isset($byKind[$version['evidence_kind']])) {
                return false;
            }
            $byKind[$version['evidence_kind']] = $version;
        }
        foreach ($requiredKinds as $kind) {
            if (! is_string($kind) || ! isset($byKind[$kind])) {
                return false;
            }
            $version = $byKind[$kind];
            $allowedTypes = $formats[$kind] ?? null;
            if (! is_array($allowedTypes) || ! in_array($version['media_type'], $allowedTypes, true)
                || $version['project_id'] !== $context['project_id'] || $version['scope_company_id'] !== $companyId
                || $version['scope_tender_id'] !== $context['tender_id'] || $version['owning_record_type'] !== 'tender.prequalification-evidence'
                || $version['owning_record_id'] !== $context['registration_id'] || (int) $version['owning_business_version'] !== (int) $context['registration_business_version']
                || $version['file_evidence_kind'] !== $kind || $version['lifecycle'] !== 'original' || $version['replaces_file_version_id'] !== null
                || ($version['expires_at'] !== null && $version['expires_at'] < now()->toDateString())) {
                return false;
            }
            if (! $this->containsExactEvidenceRef($pins, $version['file_version_id'], $kind)
                || ! $this->containsExactEvidenceRef($decisionEvidence, $version['file_version_id'], $kind)) {
                return false;
            }
        }

        return true;
    }

    /** @param list<mixed> $items */
    private function containsExactEvidenceRef(array $items, string $fileVersionId, string $kind): bool
    {
        foreach ($items as $item) {
            if (is_array($item) && ($item['fileVersionId'] ?? null) === $fileVersionId && ($item['evidenceKind'] ?? null) === $kind) {
                return true;
            }
        }

        return false;
    }

    /** @return array{0:CustomerAccount|null,1:string|null} */
    private function authorizedActor(User $user, string $tenderId, ?string $projectId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return [null, null];
        }
        if ($projectId === null) {
            $package = $this->documents->contextForCompany($tenderId, $actor->company_id);
            $projectId = is_array($package) ? ($package['project_id'] ?? null) : null;
        }
        if (! is_string($projectId)) {
            return [null, null];
        }
        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id, 'tender.documents.read', ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None, now(), self::ROLES, phase: 'Tender', recordState: 'published',
        ));

        return [$actor, $roles[0] ?? null];
    }

    /** @return array<string,mixed>|null */
    private function decodeObject(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && ! array_is_list($value) ? $value : null;
    }

    /** @return list<mixed>|null */
    private function decodeList(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && array_is_list($value) ? $value : null;
    }

    /** @param list<array<string,mixed>> $rows
     * @param  list<string>  $keys
     * @return list<array<string,mixed>>|null
     */
    private function decodeRows(array $rows, array $keys): ?array
    {
        foreach ($rows as $row) {
            foreach ($keys as $key) {
                if (! array_key_exists($key, $row)) {
                    return null;
                }
            }
        }

        return $rows;
    }
}
