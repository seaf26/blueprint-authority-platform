<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\DTOs\ScopedFileUpload;
use App\Modules\ControlledEvidence\Services\UploadScopedEvidenceFileVersion;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;

final readonly class UploadTenderPrequalificationEvidence
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderRegistrationRepository $registrations,
        private UploadScopedEvidenceFileVersion $fileUploads,
    ) {}

    /** @return array{status:string,record?:array<string,mixed>} */
    public function execute(
        User $user,
        string $tenderId,
        string $registrationId,
        string $commandId,
        string $evidenceKind,
        ?string $expiresAt,
        UploadedFile $file,
    ): array {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $context = $this->registrations->registrationUploadContext($tenderId, $registrationId);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        if ($actor->company_id !== $context['registration_company_id']
            || $actor->company_id === $context['owner_company_id']
            || $context['registration_state'] !== 'registered'
            || $context['package_state'] !== 'published'
            || ! $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $tenderId, $context['project_id'], $context['package_state'])) {
            return ['status' => 'denied'];
        }

        $requiredKinds = $this->decodeStringList($context['required_evidence_kinds'] ?? null);
        $formatMap = $this->decodeFormatMap($context['required_evidence_formats'] ?? null);
        $expiryRequirements = TenderPrequalificationConfiguration::expiryRequirementsFor($requiredKinds ?? [], $context['required_evidence_expiry'] ?? null);
        if ($requiredKinds === null || $formatMap === null || $expiryRequirements === null) {
            return ['status' => 'source-unavailable'];
        }
        if (! in_array($evidenceKind, $requiredKinds, true) || ! array_key_exists($evidenceKind, $formatMap)) {
            return ['status' => 'category-not-required'];
        }
        if ($expiryRequirements[$evidenceKind] && $expiresAt === null) {
            return ['status' => 'expiry-required'];
        }
        if ($expiresAt !== null && Carbon::parse($expiresAt)->startOfDay()->lessThan(now()->startOfDay())) {
            return ['status' => 'expired'];
        }

        $mediaType = $file->getMimeType();
        if (! is_string($mediaType) || ! in_array($mediaType, $formatMap[$evidenceKind], true)) {
            return ['status' => 'format-not-allowed'];
        }

        $outcome = $this->fileUploads->handle(new ScopedFileUpload(
            file: $file,
            commandId: $commandId,
            uploaderActorId: $actor->id,
            uploaderCompanyId: $actor->company_id,
            projectId: $context['project_id'],
            owningRecordType: 'tender.prequalification-evidence',
            owningRecordId: $registrationId,
            businessVersion: (int) $context['registration_business_version'],
            stillAuthorized: function (bool $isReplay) use ($user, $actor, $tenderId, $registrationId, $evidenceKind, $expiresAt, $formatMap, $expiryRequirements): bool {
                $currentActor = $this->authority->customerAccountFor($user);
                $current = $this->registrations->registrationUploadContext($tenderId, $registrationId);
                if ($currentActor === null || $currentActor->id !== $actor->id || $currentActor->company_id !== $actor->company_id
                    || ! in_array('Contractor', $currentActor->company->company_types, true)
                    || $current === null || $current['registration_company_id'] !== $actor->company_id
                    || $current['registration_state'] !== 'registered' || $current['package_state'] !== 'published') {
                    return false;
                }

                $requiredKinds = $this->decodeStringList($current['required_evidence_kinds'] ?? null);
                $currentFormatMap = $this->decodeFormatMap($current['required_evidence_formats'] ?? null);
                $currentExpiryRequirements = TenderPrequalificationConfiguration::expiryRequirementsFor($requiredKinds ?? [], $current['required_evidence_expiry'] ?? null);
                if ($requiredKinds === null || $currentFormatMap === null || $currentExpiryRequirements === null
                    || ! in_array($evidenceKind, $requiredKinds, true)
                    || ($currentFormatMap[$evidenceKind] ?? null) !== $formatMap[$evidenceKind]
                    || ($currentExpiryRequirements[$evidenceKind] ?? null) !== $expiryRequirements[$evidenceKind]
                    || ($currentExpiryRequirements[$evidenceKind] && $expiresAt === null)
                    || ($expiresAt !== null && Carbon::parse($expiresAt)->startOfDay()->lessThan(now()->startOfDay()))) {
                    return false;
                }

                return $this->currentlyAuthorized($user, $actor->id, $actor->company_id, $tenderId, $current['project_id'], $current['package_state']);
            },
            scopeCompanyId: $actor->company_id,
            evidenceKind: $evidenceKind,
            expiresAt: $expiresAt,
            scopeTenderId: $tenderId,
            onCreated: fn ($metadata) => $this->registrations->recordEvidenceUpload(
                $tenderId,
                $registrationId,
                $context['project_id'],
                $actor->company_id,
                $actor->id,
                self::AUTHORIZED_ROLE_IDS[0],
                $commandId,
                $metadata,
            ),
        ));

        if (! in_array($outcome->status, ['created', 'replayed'], true) || $outcome->record === null) {
            return ['status' => $outcome->status];
        }

        return ['status' => $outcome->status, 'record' => $outcome->record + [
            'evidence_kind' => $evidenceKind,
            'expires_at' => $expiresAt,
            'scope_tender_id' => $tenderId,
            'registration_id' => $registrationId,
        ]];
    }

    private function currentlyAuthorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId, string $state): bool
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! in_array('Contractor', $actor->company->company_types, true)) {
            return false;
        }

        $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.prequalification.submit',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            self::AUTHORIZED_ROLE_IDS,
            phase: 'Tender',
            recordState: $state,
        ));

        return array_intersect(self::AUTHORIZED_ROLE_IDS, $roles) !== [];
    }

    /** @return list<string>|null */
    private function decodeStringList(mixed $value): ?array
    {
        if (is_string($value)) {
            $value = json_decode($value, true);
        }

        return is_array($value) && array_is_list($value)
            && array_reduce($value, static fn (bool $valid, mixed $item): bool => $valid && is_string($item) && $item !== '', true)
            ? $value
            : null;
    }

    /** @return array<string,list<string>>|null */
    private function decodeFormatMap(mixed $value): ?array
    {
        if (is_string($value)) {
            $value = json_decode($value, true);
        }
        if (! is_array($value) || $value === []) {
            return null;
        }
        foreach ($value as $kind => $formats) {
            if (! is_string($kind) || ! is_array($formats) || ! array_is_list($formats) || $formats === []) {
                return null;
            }
            foreach ($formats as $format) {
                if (! is_string($format) || $format === '') {
                    return null;
                }
            }
        }

        return $value;
    }
}
