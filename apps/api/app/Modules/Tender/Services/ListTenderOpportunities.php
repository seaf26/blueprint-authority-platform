<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Tender\Models\TenderPrequalificationConfiguration;
use App\Modules\Tender\Repositories\Contracts\TenderRegistrationRepository;
use JsonException;

final readonly class ListTenderOpportunities
{
    /** @var list<string> */
    private const AUTHORIZED_ROLE_IDS = ['contractor-contracts-manager'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessPolicy $access,
        private TenderRegistrationRepository $registrations,
        private ScopedAccessGrantService $grants,
    ) {}

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Contractor', $actor->company->company_types, true)) {
            return ['status' => 'denied'];
        }

        $directorMayRegister = $this->grants->tenderSelfRegistrationUntil($actor->id) !== null;
        $items = [];
        foreach ($this->registrations->publishedOpportunitiesForCompany($actor->company_id) as $row) {
            $requiredEvidence = $this->decodeList($row['required_evidence_kinds']);
            $acceptedFormats = $this->decodeMap($row['required_evidence_formats'] ?? null);
            $expiryRequirements = TenderPrequalificationConfiguration::expiryRequirementsFor(
                $requiredEvidence,
                $row['required_evidence_expiry'] ?? null,
            );
            $formatKinds = array_keys($acceptedFormats);
            $expectedKinds = $requiredEvidence;
            sort($formatKinds);
            sort($expectedKinds);
            if ($requiredEvidence === [] || $expiryRequirements === null || $formatKinds !== $expectedKinds
                || array_filter($acceptedFormats, static fn (array $formats): bool => $formats === [] || count(array_filter($formats, 'is_string')) !== count($formats)) !== []) {
                return ['status' => 'unavailable'];
            }
            $roles = $this->access->authorizedRoleIds(new ScopedAccessRequest(
                $actor->id,
                'tender.register',
                ScopedGrantScope::tender($row['project_id'], $row['tender_id']),
                AppointmentRequirement::None,
                now(),
                self::AUTHORIZED_ROLE_IDS,
                phase: 'Tender',
                recordState: 'published',
            ));
            $items[] = [
                'tender_id' => $row['tender_id'],
                'project_id' => $row['project_id'],
                'project_label' => $row['project_label'],
                'package_number' => $row['package_number'],
                'scope' => [
                    'kind' => $row['scope_kind'],
                    'sections' => $this->decodeList($row['section_refs']),
                ],
                'issued_at' => $row['issued_at'],
                'initial_deadline' => $row['initial_deadline'],
                'resubmission_deadline' => $row['resubmission_deadline'],
                'bid_deadline' => $row['bid_deadline'],
                'required_evidence' => $requiredEvidence,
                'accepted_evidence_formats' => $acceptedFormats,
                'required_evidence_expiry' => $expiryRequirements,
                'business_version' => (int) $row['business_version'],
                'record_version' => (int) $row['record_version'],
                'registered' => $row['registration_id'] !== null,
                'can_register' => $row['registration_id'] === null && ($roles !== [] || $directorMayRegister),
            ];
        }

        return ['status' => 'ready', 'items' => $items];
    }

    /** @return list<string> */
    private function decodeList(mixed $value): array
    {
        try {
            $decoded = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;
        } catch (JsonException) {
            return [];
        }

        return is_array($decoded) && array_is_list($decoded) && count(array_filter($decoded, 'is_string')) === count($decoded)
            ? $decoded
            : [];
    }

    /** @return array<string,list<string>> */
    private function decodeMap(mixed $value): array
    {
        try {
            $decoded = is_string($value) ? json_decode($value, true, 512, JSON_THROW_ON_ERROR) : $value;
        } catch (JsonException) {
            return [];
        }

        if (! is_array($decoded)) {
            return [];
        }

        return array_filter($decoded, static fn (mixed $formats): bool => is_array($formats) && array_is_list($formats));
    }
}
