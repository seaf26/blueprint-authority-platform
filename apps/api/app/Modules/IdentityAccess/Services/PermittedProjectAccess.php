<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Collection;

final readonly class PermittedProjectAccess
{
    private const PHASES = ['Design', 'Tender', 'Contracts', 'Execution', 'Payments'];

    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    private const DESIGN_DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
        private ScopedAccessPolicy $policy,
    ) {}

    /**
     * @param  array<string,mixed>  $query
     * @return array{phase?:string,discipline?:string,design_discipline?:string,error?:array{field:string,code:string}}
     */
    public function selectors(array $query, bool $allowPagination): array
    {
        $allowed = ['phase', 'discipline', 'design_discipline'];
        if ($allowPagination) {
            $allowed = [...$allowed, 'cursor', 'page_size'];
        }
        foreach (array_keys($query) as $key) {
            if (! in_array($key, $allowed, true)) {
                return ['error' => ['field' => in_array($key, ['cursor', 'page_size'], true) ? $key : 'request', 'code' => 'INVALID_VALUE']];
            }
        }

        $selectors = [];
        foreach (['phase' => self::PHASES, 'discipline' => self::DISCIPLINES, 'design_discipline' => self::DESIGN_DISCIPLINES] as $field => $allowedValues) {
            if (! array_key_exists($field, $query)) {
                continue;
            }
            if (! is_string($query[$field]) || ! in_array($query[$field], $allowedValues, true)) {
                return ['error' => ['field' => $field, 'code' => 'INVALID_VALUE']];
            }
            $selectors[$field] = $query[$field];
        }
        if (isset($selectors['design_discipline']) && (($selectors['phase'] ?? null) !== 'Design' || isset($selectors['discipline']))) {
            return ['error' => ['field' => 'design_discipline', 'code' => 'INVALID_VALUE']];
        }

        return $selectors;
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    public function allows(User $user, ProjectReadReference $project, array $selectors): bool
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return false;
        }

        return $this->allowsWithCurrentGrants(
            $account,
            $this->grants->activeForCustomerAccountAt($account->id, now()),
            $project,
            $selectors,
        );
    }

    /**
     * @param  Collection<int,ScopedAccessGrant>  $grants
     * @param  array{phase?:string,discipline?:string,design_discipline?:string}  $selectors
     */
    public function allowsWithCurrentGrants(CustomerAccount $account, Collection $grants, ProjectReadReference $project, array $selectors): bool
    {
        $externalCompany = $project->ownerCompanyId !== $account->company_id;
        if ($externalCompany && ($selectors['phase'] ?? null) !== 'Design') {
            return false;
        }

        return $this->policy->allowsWithCurrentGrants(new ScopedAccessRequest(
            $account->id,
            'project.read',
            ScopedGrantScope::project($project->id),
            $externalCompany ? AppointmentRequirement::Design : AppointmentRequirement::None,
            now(),
            phase: $selectors['phase'] ?? null,
            discipline: $selectors['discipline'] ?? null,
            designDisciplines: isset($selectors['design_discipline']) ? [$selectors['design_discipline']] : null,
            recordState: $project->recordState,
        ), $grants, $account);
    }
}
