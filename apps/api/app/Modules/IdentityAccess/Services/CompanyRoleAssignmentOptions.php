<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantRoleCatalogue;
use App\Modules\IdentityAccess\Models\Company;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * Everything a company administrator needs to give a colleague a role by choosing
 * from lists: the colleagues, the roles of the company's type, and the places
 * (company, projects, tenders, contracts) the company currently takes part in.
 * The places mirror the company-administrator rule in EloquentScopedGrantMutationAuthorizer.
 */
final readonly class CompanyRoleAssignmentOptions
{
    private const LIST_LIMIT = 200;

    public function __construct(
        private OnboardingAdministration $administration,
        private ScopedGrantRoleCatalogue $roles,
    ) {}

    /** @return array{status:'denied'}|array{status:'ok',data:array<string,mixed>} */
    public function read(User $user): array
    {
        $admin = $this->administration->companyAdministrator($user);
        $company = $admin === null ? null : Company::query()->find($admin->company_id);
        if ($admin === null || $company === null || $company->status !== 'active') {
            return ['status' => 'denied'];
        }

        $roles = $this->roles->readyMadeRolesFor($company->company_types);
        $places = $this->places($company);

        $people = DB::table('customer_accounts as account')
            ->leftJoin('customer_account_login_identities as identity', 'identity.customer_account_id', '=', 'account.id')
            ->leftJoin('users as login', 'login.id', '=', 'identity.user_id')
            ->where('account.company_id', $company->id)->where('account.status', 'active')->where('account.id', '!=', $admin->id)
            ->orderBy('account.label')->limit(500)
            ->get(['account.id', 'account.label', 'login.email'])
            ->map(static fn (object $row): array => ['account_id' => (string) $row->id, 'label' => (string) $row->label, 'email' => $row->email])
            ->all();

        $roleItems = [];
        foreach ($roles as $roleId => $byKind) {
            $roleItems[] = ['role_id' => $roleId, 'permissions' => $byKind];
        }

        return ['status' => 'ok', 'data' => [
            'company' => ['id' => $company->id, 'label' => $company->label, 'company_types' => $company->company_types],
            'people' => $people,
            'roles' => $roleItems,
            'places' => $places,
            'restrictions' => ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']],
            'max_years' => 5,
            // Owner companies only: whether committee members may use the AI price review (spec 361).
            'committee_ai_review' => in_array('Owner', $company->company_types, true)
                ? (bool) DB::table('companies')->where('id', $company->id)->value('committee_members_ai_review')
                : null,
        ]];
    }

    /**
     * The places (company, projects, tenders, contracts) the company takes part in now, each with the ready-made roles
     * it may hold there. Spec 369 part 2 gives a company's team its access from this same list, leaving out tenders the
     * company has not registered for ($withOpenTenders false).
     *
     * @return list<array<string,mixed>>
     */
    public function places(Company $company, bool $withOpenTenders = true): array
    {
        $roles = $this->roles->readyMadeRolesFor($company->company_types);
        $roleIds = array_keys($roles);
        $ownerRoles = array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->isOwnerRole($roleId)));
        $designRoles = array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->requiresDesignAppointment($roleId)));
        $executionRoles = array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->requiresExecutionAppointment($roleId)));
        $staffRoles = array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->isCompanyStaffRole($roleId)));
        $contractorRoles = array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->isContractorRole($roleId)));

        $candidates = [
            ...$this->ownerPlaces($company, $ownerRoles),
            ...$this->designPlaces($company->id, $designRoles),
            ...$this->executionPlaces($company->id, $executionRoles),
            ...$this->contractorPlaces($company, $contractorRoles, $withOpenTenders),
        ];
        // Spec 368: roles about the company's own staff. The company appears once in the list, with all its roles.
        $companyPlace = [
            'kind' => 'company', 'company_id' => $company->id, 'label' => $company->label, 'project_label' => null,
            'project_id' => null, 'tender_id' => null, 'contract_id' => null,
        ];
        $companyRoleIds = $staffRoles;
        $places = [];
        foreach ($candidates as [$place, $candidateRoleIds]) {
            $allowed = array_values(array_filter($candidateRoleIds, fn (string $roleId): bool => isset($roles[$roleId][$place['kind']])));
            if ($place['kind'] === 'company') {
                $companyRoleIds = [...$allowed, ...$companyRoleIds];
            } elseif ($allowed !== []) {
                $places[] = [...$place, 'role_ids' => $allowed];
            }
        }
        if ($companyRoleIds !== []) {
            array_unshift($places, [...$companyPlace, 'role_ids' => array_values(array_unique($companyRoleIds))]);
        }

        return $places;
    }

    /**
     * @param  list<string>  $roleIds
     * @return list<array{0:array<string,?string>,1:list<string>}>
     */
    private function ownerPlaces(Company $company, array $roleIds): array
    {
        if ($roleIds === []) {
            return [];
        }
        $places = [[[
            'kind' => 'company', 'company_id' => $company->id, 'label' => $company->label, 'project_label' => null,
            'project_id' => null, 'tender_id' => null, 'contract_id' => null,
        ], $roleIds]];
        $projects = DB::table('projects')->where('owner_company_id', $company->id)->orderBy('label')->limit(self::LIST_LIMIT)->get(['id', 'label']);
        foreach ($projects as $project) {
            $places[] = [$this->place('project', (string) $project->label, (string) $project->label, (string) $project->id), $roleIds];
        }
        $tenders = DB::table('tender_packages as tender')->join('projects', 'projects.id', '=', 'tender.project_id')
            ->where('tender.owner_company_id', $company->id)->where('projects.owner_company_id', $company->id)
            ->orderBy('projects.label')->orderBy('tender.package_number')->limit(self::LIST_LIMIT)
            ->get(['tender.id', 'tender.package_number', 'tender.project_id', 'projects.label as project_label']);
        foreach ($tenders as $tender) {
            $places[] = [$this->place('tender', (string) $tender->package_number, (string) $tender->project_label, (string) $tender->project_id, (string) $tender->id), $roleIds];
        }
        $contracts = $this->contracts()->where('contracts.owner_company_id', $company->id)->where('projects.owner_company_id', $company->id)->get($this->contractColumns());
        foreach ($contracts as $contract) {
            $places[] = [$this->contractPlace($contract), $roleIds];
        }

        return $places;
    }

    /**
     * @param  list<string>  $roleIds
     * @return list<array{0:array<string,?string>,1:list<string>}>
     */
    private function designPlaces(string $companyId, array $roleIds): array
    {
        if ($roleIds === []) {
            return [];
        }
        $now = now();
        $appointments = DB::table('design_appointments as appointment')->join('projects', 'projects.id', '=', 'appointment.project_id')
            ->where('appointment.consultant_company_id', $companyId)->where('appointment.status', 'active')
            ->where('appointment.effective_from', '<=', $now)->where('appointment.effective_until', '>', $now)
            ->orderBy('projects.label')->limit(self::LIST_LIMIT)
            ->get(['appointment.project_id', 'appointment.authorised_role_ids', 'projects.label as project_label']);
        $byProject = [];
        foreach ($appointments as $appointment) {
            $authorised = json_decode((string) $appointment->authorised_role_ids, true);
            $projectId = (string) $appointment->project_id;
            $byProject[$projectId] = [
                'label' => (string) $appointment->project_label,
                'roles' => array_values(array_unique([
                    ...($byProject[$projectId]['roles'] ?? []),
                    ...array_values(array_intersect($roleIds, is_array($authorised) ? $authorised : [])),
                ])),
            ];
        }
        $places = [];
        foreach ($byProject as $projectId => $entry) {
            $places[] = [$this->place('project', $entry['label'], $entry['label'], (string) $projectId), $entry['roles']];
            $tenders = DB::table('tender_packages')->where('project_id', $projectId)->orderBy('package_number')->limit(self::LIST_LIMIT)->get(['id', 'package_number']);
            foreach ($tenders as $tender) {
                $places[] = [$this->place('tender', (string) $tender->package_number, $entry['label'], (string) $projectId, (string) $tender->id), $entry['roles']];
            }
        }

        return $places;
    }

    /**
     * @param  list<string>  $roleIds
     * @return list<array{0:array<string,?string>,1:list<string>}>
     */
    private function executionPlaces(string $companyId, array $roleIds): array
    {
        if ($roleIds === []) {
            return [];
        }
        $now = now();
        $contracts = $this->contracts()->join('execution_appointments as appointment', 'appointment.contract_id', '=', 'contracts.id')
            ->where('appointment.company_id', $companyId)->whereColumn('appointment.project_id', 'contracts.project_id')
            ->where('contracts.state', 'Active')->where('appointment.status', 'active')
            ->where('appointment.effective_from', '<=', $now)->where('appointment.effective_until', '>', $now)
            ->distinct()->get($this->contractColumns());
        $places = [];
        foreach ($contracts as $contract) {
            $places[] = [$this->contractPlace($contract), $roleIds];
        }

        return $places;
    }

    /**
     * @param  list<string>  $roleIds
     * @return list<array{0:array<string,?string>,1:list<string>}>
     */
    private function contractorPlaces(Company $company, array $roleIds, bool $withOpenTenders = true): array
    {
        if ($roleIds === []) {
            return [];
        }
        $companyId = $company->id;
        // The company itself: the storekeeper of its main store (spec 366), the Equipment Manager (spec 367) and
        // the Accountant (spec 370).
        // Roles with no company set are filtered out.
        $places = [[[
            'kind' => 'company', 'company_id' => $companyId, 'label' => $company->label, 'project_label' => null,
            'project_id' => null, 'tender_id' => null, 'contract_id' => null,
        ], $roleIds]];
        $tenders = DB::table('tender_registrations as registration')
            ->join('tender_packages as tender', 'tender.id', '=', 'registration.tender_package_id')
            ->join('projects', 'projects.id', '=', 'tender.project_id')
            ->where('registration.company_id', $companyId)->where('registration.state', 'registered')
            ->whereColumn('registration.project_id', 'tender.project_id')->whereColumn('tender.owner_company_id', 'projects.owner_company_id')
            ->orderBy('projects.label')->orderBy('tender.package_number')->limit(self::LIST_LIMIT)->distinct()
            ->get(['tender.id', 'tender.package_number', 'tender.project_id', 'projects.label as project_label']);
        foreach ($tenders as $tender) {
            $places[] = [$this->place('tender', (string) $tender->package_number, (string) $tender->project_label, (string) $tender->project_id, (string) $tender->id), $roleIds];
        }
        $registering = $withOpenTenders ? array_values(array_filter($roleIds, fn (string $roleId): bool => $this->roles->registersForTender($roleId))) : [];
        if ($registering !== []) {
            $open = DB::table('tender_packages as tender')
                ->join('projects', 'projects.id', '=', 'tender.project_id')
                ->where('tender.state', 'published')->whereColumn('tender.owner_company_id', 'projects.owner_company_id')
                ->orderBy('projects.label')->orderBy('tender.package_number')->limit(self::LIST_LIMIT)
                ->get(['tender.id', 'tender.package_number', 'tender.project_id', 'projects.label as project_label']);
            $seen = array_map(static fn (array $entry): string => (string) $entry[0]['tender_id'], array_filter($places, static fn (array $entry): bool => $entry[0]['kind'] === 'tender'));
            foreach ($open as $tender) {
                if (! in_array((string) $tender->id, $seen, true)) {
                    $places[] = [$this->place('tender', (string) $tender->package_number, (string) $tender->project_label, (string) $tender->project_id, (string) $tender->id), $registering];
                }
            }
        }
        $contracts = $this->contracts()->where('contracts.awarded_company_id', $companyId)
            ->whereColumn('contracts.owner_company_id', 'projects.owner_company_id')->whereIn('contracts.state', ['Draft', 'Active'])
            ->get($this->contractColumns());
        foreach ($contracts as $contract) {
            $places[] = [$this->contractPlace($contract), $roleIds];
        }

        return $places;
    }

    /** @return array<string,?string> */
    private function place(string $kind, string $label, string $projectLabel, string $projectId, ?string $tenderId = null, ?string $contractId = null): array
    {
        return [
            'kind' => $kind, 'company_id' => null, 'label' => $label, 'project_label' => $projectLabel,
            'project_id' => $projectId, 'tender_id' => $tenderId, 'contract_id' => $contractId,
        ];
    }

    /** @return array<string,?string> */
    private function contractPlace(object $contract): array
    {
        $label = implode(' - ', array_filter([(string) ($contract->package_number ?? ''), (string) ($contract->contractor_label ?? '')], static fn (string $part): bool => $part !== ''));

        return $this->place('contract', $label, (string) $contract->project_label, (string) $contract->project_id, null, (string) $contract->id);
    }

    private function contracts(): Builder
    {
        return DB::table('contracts')->join('projects', 'projects.id', '=', 'contracts.project_id')
            ->leftJoin('tender_packages as tender', 'tender.id', '=', 'contracts.tender_package_id')
            ->leftJoin('companies as contractor', 'contractor.id', '=', 'contracts.awarded_company_id')
            ->orderBy('projects.label')->orderBy('tender.package_number')->limit(self::LIST_LIMIT);
    }

    /** @return list<string> */
    private function contractColumns(): array
    {
        return ['contracts.id', 'contracts.project_id', 'projects.label as project_label', 'tender.package_number', 'contractor.label as contractor_label'];
    }
}
