<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\ControlledEvidence\Repositories\Contracts\FileVersionRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderPrequalificationRepository;
use JsonException;

final readonly class ReadTenderPrequalification
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderPrequalificationRepository $prequalification,
        private FileVersionRepository $fileVersions,
    ) {}

    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $context = $this->prequalification->submissionContext($tenderId, $actor->company_id);
        if ($context === null) {
            return ['status' => 'inaccessible'];
        }
        if ($context['registration_state'] !== 'registered'
            || $context['package_state'] !== 'published'
            || $context['company_id'] !== $actor->company_id
            || $context['owner_company_id'] === $actor->company_id) {
            return ['status' => 'inaccessible'];
        }
        if (! $this->authorized($user, $actor->id, $actor->company_id, $tenderId, $context['project_id'])) {
            return ['status' => 'denied'];
        }

        $kinds = $this->decodeStringList($context['required_evidence_kinds'] ?? null);
        $formats = $this->decodeFormatMap($context['required_evidence_formats'] ?? null);
        $expiryRequirements = TenderPrequalificationConfiguration::expiryRequirementsFor($kinds ?? [], $context['required_evidence_expiry'] ?? null);
        if ($kinds === null || $formats === null || $expiryRequirements === null || array_diff($kinds, array_keys($formats)) !== []) {
            return ['status' => 'unavailable'];
        }

        $required = [];
        foreach ($kinds as $kind) {
            $required[] = [
                'evidence_kind' => $kind,
                'accepted_media_types' => $formats[$kind],
                'expiry_required' => $expiryRequirements[$kind],
            ];
        }

        return [
            'status' => 'ready',
            'data' => [
                'tender_id' => $tenderId,
                'project_id' => $context['project_id'],
                'registration_id' => $context['registration_id'],
                'registration_state' => $context['registration_state'],
                'package_business_version' => (int) $context['package_business_version'],
                'requirements_version_id' => $context['requirements_version_id'],
                'registration_business_version' => (int) $context['registration_business_version'],
                'registration_record_version' => (int) $context['registration_record_version'],
                'server_time' => now()->toISOString(),
                'deadlines' => [
                    'initial' => $context['initial_deadline'],
                    'resubmission' => $context['resubmission_deadline'],
                    'bid' => $context['bid_deadline'],
                ],
                'resubmission_rule' => $context['resubmission_rule'],
                'required_evidence' => $required,
                'evidence_versions' => array_map(static fn ($version): array => [
                    'file_version_id' => $version->id,
                    'filename' => $version->filename,
                    'media_type' => $version->mediaType,
                    'server_recorded_at' => $version->serverRecordedAt,
                    'evidence_kind' => $version->evidenceKind,
                    'expires_at' => $version->expiresAt,
                ], $this->fileVersions->listOriginalTenderPrequalificationVersions(
                    $context['project_id'],
                    $actor->company_id,
                    $tenderId,
                    $context['registration_id'],
                    (int) $context['registration_business_version'],
                )),
                'attempts' => $this->prequalification->attemptsForRegistration($context['registration_id']),
            ],
        ];
    }

    private function authorized(User $user, string $accountId, string $companyId, string $tenderId, string $projectId): bool
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || $actor->id !== $accountId || $actor->company_id !== $companyId
            || ! in_array('Contractor', $actor->company->company_types, true)) {
            return false;
        }

        return $this->access->authorizedRoleIds(new ScopedAccessRequest(
            $actor->id,
            'tender.prequalification.submit',
            ScopedGrantScope::tender($projectId, $tenderId),
            AppointmentRequirement::None,
            now(),
            self::AUTHORIZED_ROLE_IDS,
            phase: 'Tender',
            recordState: 'published',
        )) !== [];
    }

    /** @return list<string>|null */
    private function decodeStringList(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
        }

        return is_array($value) && array_is_list($value)
            && $value !== []
            && array_reduce($value, static fn (bool $valid, mixed $item): bool => $valid && is_string($item) && $item !== '', true)
            ? $value
            : null;
    }

    /** @return array<string,list<string>>|null */
    private function decodeFormatMap(mixed $value): ?array
    {
        try {
            if (is_string($value)) {
                $value = json_decode($value, true, 512, JSON_THROW_ON_ERROR);
            }
        } catch (JsonException) {
            return null;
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
