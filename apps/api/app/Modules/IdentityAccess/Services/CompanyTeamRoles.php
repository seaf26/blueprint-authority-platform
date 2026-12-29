<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Authorisation\TeamJobCatalogue;
use Illuminate\Support\Facades\DB;

/**
 * Spec 369: the roles a company's saved team stands for — each person named for a job holds that job's roles, plus the
 * roles of the jobs the team size folds into it.
 */
final readonly class CompanyTeamRoles
{
    public function __construct(private TeamJobCatalogue $catalogue) {}

    /** @return array<string,list<string>> account id → role ids */
    public function forCompany(string $companyId): array
    {
        $byAccount = [];
        foreach (DB::table('company_team_structures')->where('company_id', $companyId)->get(['company_type', 'team_size', 'assignments']) as $team) {
            $type = (string) $team->company_type;
            $size = (string) $team->team_size;
            $assignments = (array) json_decode((string) $team->assignments, true);
            foreach ($this->catalogue->shownJobs($type, $size) as $job) {
                $roles = $this->catalogue->rolesCoveredBy($type, $size, $job);
                foreach ((array) ($assignments[$job] ?? []) as $accountId) {
                    if (is_string($accountId)) {
                        $byAccount[$accountId] = array_values(array_unique([...($byAccount[$accountId] ?? []), ...$roles]));
                    }
                }
            }
        }

        return $byAccount;
    }

    /** @return list<string> */
    public function rolesOf(string $companyId, string $accountId): array
    {
        return $this->forCompany($companyId)[$accountId] ?? [];
    }
}
