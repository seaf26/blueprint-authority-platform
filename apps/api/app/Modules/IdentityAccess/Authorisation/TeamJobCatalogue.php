<?php

namespace App\Modules\IdentityAccess\Authorisation;

/**
 * Spec 369: the plain "jobs" a company fills on its Your team page. A job stands for one or more existing roles of
 * {@see ScopedGrantRoleCatalogue}; nothing here adds a permission. A smaller team size shows fewer jobs and folds the
 * rest into a shown job, so every job is always covered by someone. Roles outside these jobs (Storekeeper, Equipment
 * Manager, HR Officer, Auditor) are still given by hand on the Role access page.
 */
final class TeamJobCatalogue
{
    public const SIZES = ['s', 'm', 'l'];

    public const MAX_PEOPLE_PER_JOB = 20;

    /** @var array<string,array<string,list<string>>> company type → job → roles it stands for */
    private const JOBS = [
        'Owner' => [
            'ceo' => ['owner-ceo'],
            'pm' => ['owner-project-manager'],
            'tech' => ['owner-technical-reviewer', 'owner-document-controller'],
            'proc' => ['owner-procurement-manager'],
            'fin' => ['owner-finance'],
            'comm' => ['owner-tender-committee-chair', 'owner-tender-committee-member', 'owner-technical-evaluator'],
        ],
        'Consultant' => [
            'pd' => ['consultant-project-director', 'design-project-director'],
            'de' => ['consultant-discipline-engineer'],
            'dc' => ['consultant-document-controller'],
            're' => ['execution-resident-engineer'],
            'se' => ['execution-site-engineer'],
            'qs' => ['execution-quantity-surveyor', 'execution-scheduler'],
        ],
        'Contractor' => [
            'dir' => ['contractor-director'],
            'cm' => ['contractor-contracts-manager', 'contractor-estimator'],
            'sm' => ['contractor-site-manager'],
            'se' => ['contractor-site-engineer'],
        ],
    ];

    /** @var array<string,array<string,array<string,string>>> company type → size → hidden job → the shown job that does it */
    private const FOLDED = [
        'Owner' => [
            's' => ['tech' => 'pm', 'proc' => 'pm', 'comm' => 'pm', 'fin' => 'ceo'],
            'm' => ['comm' => 'proc', 'fin' => 'ceo'],
            'l' => [],
        ],
        'Consultant' => [
            's' => ['de' => 'pd', 'dc' => 'pd', 'se' => 're', 'qs' => 'pd'],
            'm' => ['dc' => 'de', 'qs' => 'se'],
            'l' => [],
        ],
        'Contractor' => [
            's' => ['cm' => 'dir', 'se' => 'sm'],
            'm' => [],
            'l' => [],
        ],
    ];

    /**
     * Pairs of jobs the app already refuses to let one person do on the same record: the owner's technical signer cannot
     * make the CEO decision on a drawing, and the consultant who measures a payment claim cannot certify it. No size
     * folds both jobs of a pair into one job.
     *
     * @var array<string,list<array{0:string,1:string}>>
     */
    private const DIFFERENT_PEOPLE = [
        'Owner' => [['tech', 'ceo']],
        'Consultant' => [['qs', 're']],
        'Contractor' => [],
    ];

    /** @return list<array{0:string,1:string}> */
    public function differentPeoplePairs(string $companyType): array
    {
        return self::DIFFERENT_PEOPLE[$companyType] ?? [];
    }

    public function supports(string $companyType): bool
    {
        return isset(self::JOBS[$companyType]);
    }

    /** @return array<string,list<string>> job → roles */
    public function jobs(string $companyType): array
    {
        return self::JOBS[$companyType] ?? [];
    }

    /** @return list<string> the jobs a size shows, in catalogue order */
    public function shownJobs(string $companyType, string $size): array
    {
        $folded = self::FOLDED[$companyType][$size] ?? null;
        if ($folded === null) {
            return [];
        }

        return array_values(array_filter(array_keys(self::JOBS[$companyType]), static fn (string $job): bool => ! isset($folded[$job])));
    }

    /** @return array<string,string> hidden job → the shown job that does it */
    public function foldedJobs(string $companyType, string $size): array
    {
        return self::FOLDED[$companyType][$size] ?? [];
    }

    /**
     * Every role a shown job covers at a size: its own roles plus those of the jobs folded into it.
     *
     * @return list<string>
     */
    public function rolesCoveredBy(string $companyType, string $size, string $job): array
    {
        $roles = self::JOBS[$companyType][$job] ?? [];
        foreach ($this->foldedJobs($companyType, $size) as $hidden => $shown) {
            if ($shown === $job) {
                $roles = [...$roles, ...self::JOBS[$companyType][$hidden]];
            }
        }

        return $roles;
    }
}
