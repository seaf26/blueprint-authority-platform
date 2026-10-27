<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\ConsultantAppointmentAccess;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Collection;

final readonly class PermittedProjectAccess
{
    private const PHASES = ['Design', 'Tender', 'Contracts', 'Execution', 'Payments'];

    private const DISCIPLINES = ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing'];

    private const DESIGN_DISCIPLINES = ['architectural', 'structural', 'mep', 'low-current', 'civil'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
        private ConsultantAppointmentAccess $appointments,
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
        foreach ($grants as $grant) {
            if ($this->grantMatches($grant, $project, $selectors, $account->company_id)
                && $this->companyAndAppointmentMatch($grant, $project, $account->company_id, $selectors)) {
                return true;
            }
        }

        return false;
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function grantMatches(ScopedAccessGrant $grant, ProjectReadReference $project, array $selectors, string $accountCompanyId): bool
    {
        if ($grant->company_id !== $accountCompanyId || $grant->scope_kind !== 'project' || $grant->scope_project_id !== $project->id
            || ! in_array('project.read', $grant->permission_ids, true)) {
            return false;
        }

        $context = $grant->context;
        $restrictions = $grant->restrictions;
        if (! is_array($context) || ! is_array($restrictions)
            || ! $this->recordStateMatches($restrictions['recordStates'] ?? null, $project->recordState)) {
            return false;
        }

        $isDesignV3 = ($context['phase'] ?? null) === 'Design' && is_array($context['designDisciplines'] ?? null);
        if ($isDesignV3) {
            return ($selectors['phase'] ?? null) === 'Design'
                && ! isset($selectors['discipline'])
                && isset($selectors['design_discipline'])
                && in_array($selectors['design_discipline'], $context['designDisciplines'], true);
        }

        return $this->restrictionMatches($restrictions['phases'] ?? null, $selectors['phase'] ?? null, 'ALL_PHASES')
            && $this->restrictionMatches($restrictions['disciplines'] ?? null, $selectors['discipline'] ?? null, 'ALL_DISCIPLINES')
            && ! isset($selectors['design_discipline']);
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function companyAndAppointmentMatch(ScopedAccessGrant $grant, ProjectReadReference $project, string $accountCompanyId, array $selectors): bool
    {
        if ($project->ownerCompanyId === $accountCompanyId) {
            return true;
        }
        if (($selectors['phase'] ?? null) !== 'Design' && ($grant->context['phase'] ?? null) !== 'Design') {
            return false;
        }

        return $this->appointments->hasEffectiveDesignAppointment($accountCompanyId, $project->id, $grant->role_id, now());
    }

    private function restrictionMatches(mixed $values, ?string $selector, string $allValue): bool
    {
        if (! is_array($values) || $values === []) {
            return false;
        }
        if ($selector === null) {
            return $values === [$allValue];
        }

        return $values === [$allValue] || in_array($selector, $values, true);
    }

    private function recordStateMatches(mixed $states, ?string $recordState): bool
    {
        if (! is_array($states) || $states === [] || $recordState === null) {
            return false;
        }

        return $states === ['ALL_RECORD_STATES'] || in_array($recordState, $states, true);
    }
}
