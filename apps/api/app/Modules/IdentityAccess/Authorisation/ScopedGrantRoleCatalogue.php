<?php

namespace App\Modules\IdentityAccess\Authorisation;

/**
 * The approved construction-role/context matrix. Platform and billing roles
 * are deliberately absent: they cannot create construction grant authority.
 */
final class ScopedGrantRoleCatalogue
{
    /** @var array<string,array{company_type:string,contexts:list<string>}> */
    private const ROLES = [
        'owner-administrator' => ['company_type' => 'Owner', 'contexts' => ['company', 'project', 'tender', 'contract']],
        'owner-ceo' => ['company_type' => 'Owner', 'contexts' => ['company', 'project', 'tender', 'contract']],
        'owner-project-manager' => ['company_type' => 'Owner', 'contexts' => ['company', 'project', 'contract']],
        'owner-procurement-manager' => ['company_type' => 'Owner', 'contexts' => ['project', 'tender', 'contract']],
        'owner-technical-reviewer' => ['company_type' => 'Owner', 'contexts' => ['project']],
        'owner-document-controller' => ['company_type' => 'Owner', 'contexts' => ['project']],
        'owner-finance' => ['company_type' => 'Owner', 'contexts' => ['project', 'contract']],
        'owner-technical-evaluator' => ['company_type' => 'Owner', 'contexts' => ['tender']],
        'owner-tender-committee-chair' => ['company_type' => 'Owner', 'contexts' => ['tender']],
        'owner-tender-committee-member' => ['company_type' => 'Owner', 'contexts' => ['tender']],
        'owner-auditor' => ['company_type' => 'Owner', 'contexts' => ['project', 'tender', 'contract']],
        'consultant-project-director' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        // Roles the Design endpoints actually check for consultant staff.
        'consultant-discipline-engineer' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        'consultant-document-controller' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        'design-project-director' => ['company_type' => 'Consultant', 'contexts' => ['project', 'tender']],
        'design-lead-architect' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        'design-discipline-engineer' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        'design-document-controller' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        'contractor-director' => ['company_type' => 'Contractor', 'contexts' => ['tender', 'contract']],
        'contractor-contracts-manager' => ['company_type' => 'Contractor', 'contexts' => ['tender']],
        'contractor-estimator' => ['company_type' => 'Contractor', 'contexts' => ['tender']],
        'contractor-site-manager' => ['company_type' => 'Contractor', 'contexts' => ['contract']],
        'contractor-site-engineer' => ['company_type' => 'Contractor', 'contexts' => ['contract']],
        'contractor-document-controller' => ['company_type' => 'Contractor', 'contexts' => ['contract']],
        'execution-resident-engineer' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-site-engineer' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-scheduler' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-document-controller' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-quantity-surveyor' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
    ];

    /**
     * Ready-made permission sets: what a role needs in one scope kind, taken from the
     * permission and role each endpoint already checks. Roles or scope kinds that are
     * not listed here have no ready-made set yet.
     *
     * @var array<string,array<string,list<string>>>
     */
    private const DEFAULT_PERMISSIONS = [
        'owner-ceo' => [
            'project' => [
                'project.read', 'project.settings.manage', 'design.workspace.read',
                'design.ceo.approve', 'design.ceo.reject', 'design.discipline.freeze', 'design.discipline.unfreeze',
            ],
        ],
        'owner-project-manager' => [
            'project' => ['project.read', 'project.settings.manage', 'project.design-appointment.manage', 'design.workspace.read'],
        ],
    ];

    /** @return list<string> */
    public function defaultPermissions(string $roleId, string $scopeKind): array
    {
        return self::DEFAULT_PERMISSIONS[$roleId][$scopeKind] ?? [];
    }

    /** @param list<string> $companyTypes */
    public function supports(string $roleId, string $scopeKind, array $companyTypes): bool
    {
        $definition = self::ROLES[$roleId] ?? null;

        return $definition !== null
            && in_array($scopeKind, $definition['contexts'], true)
            && in_array($definition['company_type'], $companyTypes, true);
    }

    public function isProtected(string $roleId): bool
    {
        return $roleId === 'owner-administrator';
    }

    public function requiresDesignAppointment(string $roleId): bool
    {
        return str_starts_with($roleId, 'design-') || str_starts_with($roleId, 'consultant-');
    }

    public function requiresExecutionAppointment(string $roleId): bool
    {
        return str_starts_with($roleId, 'execution-');
    }

    public function requiresOrganisationNomination(string $roleId, string $scopeKind): bool
    {
        return $scopeKind === 'company' && in_array($roleId, ['owner-ceo', 'owner-project-manager'], true);
    }

    public function isOwnerRole(string $roleId): bool
    {
        return str_starts_with($roleId, 'owner-');
    }

    public function isContractorRole(string $roleId): bool
    {
        return str_starts_with($roleId, 'contractor-');
    }
}
