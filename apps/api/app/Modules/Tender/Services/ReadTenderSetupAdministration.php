<?php

namespace App\Modules\Tender\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Tender\Repositories\Contracts\TenderSetupRepository;

final readonly class ReadTenderSetupAdministration
{
    private const ROLE_ID = 'platform-tender-operations';

    public function __construct(private CurrentCustomerAuthority $authority, private TenderSetupRepository $setup) {}

    /** @return list<array{id:string,code:string,label:string,active:bool}>|null */
    public function workFields(User $user): ?array
    {
        if (! $this->authorized($user)) {
            return null;
        }

        return $this->setup->setupWorkFields();
    }

    /** @return array{project_id:string,work_field_id:string,versions:list<array{id:string,version:int,standard_document:array<string,mixed>,active:bool}>,active_version:array{criteria_id:string,criteria_version:int}|null}|null */
    public function criteriaVersions(User $user, string $projectId, string $workFieldId): ?array
    {
        if (! $this->authorized($user)) {
            return null;
        }

        return $this->setup->criteriaVersionsForPair($projectId, $workFieldId);
    }

    private function authorized(User $user): bool
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null || ! in_array('Platform', $actor->company->company_types, true)) {
            return false;
        }

        return $this->authority->roleForCompanyAction(
            $user,
            'tender.setup.manage',
            AppointmentRequirement::None,
            [self::ROLE_ID],
            'Tender',
        ) !== null;
    }
}
