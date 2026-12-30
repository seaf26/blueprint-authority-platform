<?php

namespace App\Modules\IdentityAccess\Authorisation;

/**
 * The approved construction-role/context matrix. Platform and billing roles
 * are deliberately absent: they cannot create construction grant authority.
 */
final class ScopedGrantRoleCatalogue
{
    private const ANY_CUSTOMER_COMPANY = '*';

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
        'owner-tender-committee-chair' => ['company_type' => 'Owner', 'contexts' => ['company', 'tender']],
        'owner-tender-committee-member' => ['company_type' => 'Owner', 'contexts' => ['company', 'tender']],
        'owner-auditor' => ['company_type' => 'Owner', 'contexts' => ['project', 'tender', 'contract']],
        'consultant-project-director' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        // Roles the Design endpoints actually check for consultant staff.
        'consultant-discipline-engineer' => ['company_type' => 'Consultant', 'contexts' => ['project']],
        // Contract context: the consultant's document controller routes Site RFIs (site.rfi.assign) to engineers.
        'consultant-document-controller' => ['company_type' => 'Consultant', 'contexts' => ['project', 'contract']],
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
        // Spec 364: the company's Buyer. Reads purchasing only, so not in the contract chat and no payment claims.
        'contractor-buyer' => ['company_type' => 'Contractor', 'contexts' => ['contract']],
        // Spec 367: looks after the whole company's machines, which move between projects, so it is given for the company.
        'contractor-equipment-manager' => ['company_type' => 'Contractor', 'contexts' => ['company']],
        // Spec 366: keeps one contract's site store (contract), or the main store and every site store (company).
        'contractor-storekeeper' => ['company_type' => 'Contractor', 'contexts' => ['company', 'contract']],
        // Spec 370: keeps the company's own books; it opens no project page.
        'contractor-accountant' => ['company_type' => 'Contractor', 'contexts' => ['company']],
        'execution-resident-engineer' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-site-engineer' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-scheduler' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-document-controller' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        'execution-quantity-surveyor' => ['company_type' => 'Consultant', 'contexts' => ['contract']],
        // Spec 368: the company's own staff records. Any customer company may have one, so it names no company type.
        'hr-officer' => ['company_type' => self::ANY_CUSTOMER_COMPANY, 'contexts' => ['company']],
    ];

    /**
     * Ready-made permission sets: what a role needs in one scope kind, as the endpoints
     * actually check it (permission, scope kind and allowed roles read from every
     * authorisation check in the API). Roles or scope kinds that are not listed have no
     * ready-made set yet and can only be given through the advanced form.
     *
     * @var array<string,array<string,list<string>>>
     */
    private const DEFAULT_PERMISSIONS = [
        'owner-administrator' => [
            'contract' => [
                'contract.read', 'contract.site-inspection-sla.configure', 'site.ncr.deadline.change', 'site.ncr.read', 'site.outage.verify',
            ],
        ],
        'owner-ceo' => [
            'company' => [
                'project.create',
            ],
            'project' => [
                'design.ceo.approve', 'design.ceo.reject', 'design.discipline.freeze', 'design.discipline.unfreeze', 'design.workspace.read',
                'project.read', 'project.settings.manage',
            ],
            'tender' => [
                'tender.award.approve',
            ],
            'contract' => [
                'contract.completion.configure', 'contract.completion.countersign', 'contract.defect.close', 'contract.defect.correct',
                'contract.defect.report', 'contract.draft.read', 'contract.read', 'contract.sign', 'ipc.owner-approve',
                'payments.variation-order.owner-value-approve', 'site.ir.dispute.finalize', 'site.ir.dispute.release', 'site.ncr.deadline.change',
                'site.ncr.read',
            ],
        ],
        'owner-project-manager' => [
            'company' => [
                'project.create',
            ],
            'project' => [
                'design.workspace.read', 'project.design-appointment.manage', 'project.read', 'project.settings.manage',
            ],
            'contract' => [
                'contract.defect.close', 'contract.defect.correct', 'contract.defect.report', 'contract.draft.read',
                'contract.execution-appointment.manage', 'contract.handover.sign', 'contract.programme.read', 'contract.read',
                'payments.ipc.quantity-dispute.owner-resolve', 'site.daily-report.read', 'site.meeting.read', 'site.ncr.deadline.change',
                'site.ncr.read',
            ],
        ],
        'owner-procurement-manager' => [
            'project' => [
                'project.read', 'tender.publish',
            ],
            'tender' => [
                'contract.draft.create', 'tender.addendum.publish', 'tender.award.approve', 'tender.clarification.request',
                'tender.evaluation.configure', 'tender.opening.configure', 'tender.status.read',
            ],
            'contract' => [
                'contract.draft.manage', 'contract.draft.read', 'contract.read', 'contract.site-inspection-sla.configure',
            ],
        ],
        'owner-technical-reviewer' => [
            'project' => [
                'design.comment.close', 'design.comment.dispute', 'design.comment.raise', 'design.signoff.record', 'design.workspace.read',
                'project.read',
            ],
        ],
        'owner-document-controller' => [
            'project' => [
                'design.transmittal.receive', 'design.transmittal.sla.configure', 'project.read',
            ],
        ],
        'owner-finance' => [
            'project' => [
                'project.read',
            ],
            'contract' => [
                'contract.read', 'ipc.owner-approve', 'payment.installment.verify', 'payments.ipc.quantity-dispute.owner-resolve',
            ],
        ],
        'owner-technical-evaluator' => [
            'tender' => [
                'tender.evaluation.score', 'tender.prequalification.evaluate',
            ],
        ],
        'owner-tender-committee-chair' => [
            // Owner decision 23 Dec 2026: a standing committee. Given for the whole company, the role reaches every
            // tender of the company, existing and new (CompanyWideRoleSync gives each tender its own grant).
            'company' => [
                'tender.evaluation.score', 'tender.opening.attend',
            ],
            'tender' => [
                'tender.evaluation.score', 'tender.opening.attend',
            ],
        ],
        'owner-tender-committee-member' => [
            // Owner decision 23 Dec 2026: a standing committee. Given for the whole company, the role reaches every
            // tender of the company, existing and new (CompanyWideRoleSync gives each tender its own grant).
            'company' => [
                'tender.evaluation.score', 'tender.opening.attend',
            ],
            'tender' => [
                'tender.evaluation.score', 'tender.opening.attend',
            ],
        ],
        'owner-auditor' => [
            'project' => [
                'design.evidence.export', 'project.read',
            ],
            'contract' => [
                'contract.read', 'design.evidence.export',
            ],
        ],
        'consultant-project-director' => [
            'project' => [
                'design.concept.approve', 'design.concept.submit', 'design.dependency.close', 'design.dependency.record',
                'design.discipline.configure', 'design.discipline.freeze', 'design.workspace.read', 'project.read',
            ],
        ],
        'consultant-discipline-engineer' => [
            'project' => [
                'design.comment.resolve', 'design.comment.respond', 'design.concept.submit', 'design.drawing.register', 'design.drawing.submit',
                'design.revision.upload', 'design.workspace.read', 'project.read', 'site.rfi.read', 'site.rfi.respond',
            ],
        ],
        'consultant-document-controller' => [
            'project' => [
                'design.transmittal.issue', 'design.workspace.read', 'project.read',
            ],
            'contract' => [
                'contract.read', 'site.rfi.assign', 'site.rfi.read',
            ],
        ],
        'design-project-director' => [
            'project' => [
                'design.workspace.read', 'project.read',
            ],
            'tender' => [
                'tender.clarification.answer', 'tender.evaluation.score',
            ],
        ],
        'design-lead-architect' => [
            'project' => [
                'design.workspace.read', 'project.read',
            ],
        ],
        'design-discipline-engineer' => [
            'project' => [
                'design.workspace.read', 'project.read',
            ],
        ],
        'design-document-controller' => [
            'project' => [
                'design.workspace.read', 'project.read',
            ],
        ],
        'contractor-director' => [
            'tender' => [
                'tender.loa.respond',
            ],
            'contract' => [
                'contract.draft.read', 'contract.read', 'contract.sign', 'payment.receipt.confirm',
            ],
        ],
        'contractor-contracts-manager' => [
            'tender' => [
                'tender.clarification.submit', 'tender.documents.read', 'tender.prequalification.submit', 'tender.register', 'tender.status.read',
            ],
        ],
        'contractor-estimator' => [
            'tender' => [
                'tender.addendum.acknowledge', 'tender.bid.submit', 'tender.clarification.submit', 'tender.documents.read', 'tender.status.read',
            ],
        ],
        'contractor-site-manager' => [
            'contract' => [
                'contract.defect.correct', 'contract.defect.report', 'contract.handover.sign', 'contract.programme.read', 'contract.programme.submit',
                'contract.progress.submit', 'contract.read', 'payments.ipc.quantity-dispute.escalate', 'payments.ipc.quantity-dispute.submit',
                'payments.variation-order.propose', 'site.daily-report.read', 'site.drawing.submit', 'site.ir.dispute', 'site.ir.dispute.escalate',
                'site.meeting.action.complete', 'site.meeting.read', 'site.ncr.read', 'site.ncr.respond', 'site.team.change.request',
                'site.team.member.commence',
            ],
        ],
        'contractor-site-engineer' => [
            'contract' => [
                'contract.read', 'payments.ipc.submit', 'site.daily-report.revise', 'site.daily-report.submit', 'site.drawing.submit',
                'site.ir.submit', 'site.rfi.read', 'site.rfi.submit',
            ],
        ],
        'contractor-buyer' => [
            'contract' => [
                'purchasing.read',
            ],
        ],
        'contractor-equipment-manager' => [
            'company' => [
                'equipment.manage',
            ],
        ],
        // Only the store: no contract.read, so a storekeeper never opens the contract and its prices.
        'contractor-storekeeper' => [
            'company' => ['stock.store.keep'],
            'contract' => ['stock.store.keep'],
        ],
        'contractor-accountant' => [
            'company' => ['accounting.books.keep'],
        ],
        'execution-resident-engineer' => [
            'contract' => [
                'contract.completion.issue', 'contract.defect.close', 'contract.defect.correct', 'contract.defect.report', 'contract.handover.create',
                'contract.handover.sign', 'contract.programme.read', 'contract.programme.review', 'contract.read',
                'payments.ipc.quantity-dispute.re-review', 'payments.ipc.re-certify', 'payments.variation-order.propose',
                'payments.variation-order.re-scope-approve', 'site.daily-report.read', 'site.ir.claim', 'site.ir.dispute.review',
                'site.drawing.note.manage', 'site.meeting.issue', 'site.meeting.read', 'site.ncr.close', 'site.ncr.deadline.change',
                'site.ncr.raise', 'site.ncr.read', 'site.rfi.read', 'site.rfi.receive',
            ],
        ],
        'execution-site-engineer' => [
            'contract' => [
                'contract.read', 'site.drawing.review', 'site.ir.claim', 'site.ir.grade-a', 'site.ir.grade-b', 'site.ir.grade-c', 'site.ir.grade-d',
                'site.ncr.close', 'site.ncr.read', 'site.rfi.read', 'site.rfi.receive', 'site.team.change.review',
            ],
        ],
        'execution-scheduler' => [
            'contract' => [
                'contract.programme.read', 'contract.programme.review', 'contract.read',
            ],
        ],
        'execution-quantity-surveyor' => [
            'contract' => [
                'contract.read', 'payments.ipc.qs-certify',
            ],
        ],
        'hr-officer' => [
            'company' => [
                'hr.people.manage',
            ],
        ],
    ];

    /** @return list<string> */
    public function defaultPermissions(string $roleId, string $scopeKind): array
    {
        return self::DEFAULT_PERMISSIONS[$roleId][$scopeKind] ?? [];
    }

    /**
     * Roles of the given company types that have a ready-made permission set, with
     * that set per scope kind the role is allowed in. Protected roles are left out.
     *
     * @param  list<string>  $companyTypes
     * @return array<string,array<string,list<string>>>
     */
    public function readyMadeRolesFor(array $companyTypes): array
    {
        $roles = [];
        foreach (self::ROLES as $roleId => $definition) {
            if (! $this->fitsCompany($definition['company_type'], $companyTypes) || $this->isProtected($roleId)) {
                continue;
            }
            foreach ($definition['contexts'] as $scopeKind) {
                $permissions = $this->defaultPermissions($roleId, $scopeKind);
                if ($permissions !== []) {
                    $roles[$roleId][$scopeKind] = $permissions;
                }
            }
        }

        return $roles;
    }

    /** @param list<string> $companyTypes */
    public function supports(string $roleId, string $scopeKind, array $companyTypes): bool
    {
        $definition = self::ROLES[$roleId] ?? null;

        return $definition !== null
            && in_array($scopeKind, $definition['contexts'], true)
            && $this->fitsCompany($definition['company_type'], $companyTypes);
    }

    /** @param list<string> $companyTypes */
    private function fitsCompany(string $roleCompanyType, array $companyTypes): bool
    {
        return $roleCompanyType === self::ANY_CUSTOMER_COMPANY
            ? array_intersect(['Owner', 'Consultant', 'Contractor'], $companyTypes) !== []
            : in_array($roleCompanyType, $companyTypes, true);
    }

    /** Roles about the company's own staff, whatever the company's type. They never reach a project. */
    public function isCompanyStaffRole(string $roleId): bool
    {
        return (self::ROLES[$roleId]['company_type'] ?? null) === self::ANY_CUSTOMER_COMPANY;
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

    /** The one contractor role that may be given on a published tender before the company has registered: it is the role that registers. */
    public function registersForTender(string $roleId): bool
    {
        return $roleId === 'contractor-contracts-manager';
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
