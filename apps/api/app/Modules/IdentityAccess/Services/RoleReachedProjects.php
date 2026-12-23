<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Projects a person reaches only through a current tender or contract role (owner decision 2026-12-09): they are
 * listed in "My projects" and the project picker, and open on that tender or contract, never on project-wide
 * records. A contract role counts while its grant is active. A tender role counts while its grant is active for
 * the project owner's own people; for anyone else (bidders) only until the tender is awarded, except the company
 * that won, which keeps it and then reaches the project through its contract.
 */
final readonly class RoleReachedProjects
{
    /** Letter-of-award states that close the tender for the bidders that did not win. */
    private const AWARDED_STATES = ['issued', 'accepted'];

    /** Roles that open no page of the project itself (spec 366: a storekeeper works on the company's Stock page). */
    private const ROLES_WITHOUT_PROJECT_PAGES = ['contractor-storekeeper'];

    public function __construct(private ProjectReadReferenceReader $projects) {}

    /**
     * @param  Collection<int,ScopedAccessGrant>  $grants  the account's current grants
     * @return array<string,array{kind:'contract',contract_id:string}|array{kind:'tender',tender_id:string}>
     *                                                                                                       keyed by project id; a contract wins over a tender on the same project
     */
    public function forAccount(CustomerAccount $account, Collection $grants): array
    {
        $reached = [];
        $roleGrants = $grants
            ->filter(fn (ScopedAccessGrant $grant): bool => in_array($grant->scope_kind, ['contract', 'tender'], true)
                && ! in_array($grant->role_id, self::ROLES_WITHOUT_PROJECT_PAGES, true)
                && is_string($grant->scope_project_id) && $grant->scope_project_id !== '')
            ->sortBy(fn (ScopedAccessGrant $grant): string => ($grant->scope_kind === 'contract' ? '0' : '1').$grant->id)
            ->values();

        foreach ($roleGrants as $grant) {
            $projectId = (string) $grant->scope_project_id;
            if (isset($reached[$projectId])) {
                continue;
            }
            if ($grant->scope_kind === 'contract') {
                $contractId = (string) $grant->scope_contract_id;
                if ($contractId !== '' && DB::table('contracts')->where('id', $contractId)->where('project_id', $projectId)->exists()) {
                    $reached[$projectId] = ['kind' => 'contract', 'contract_id' => $contractId];
                }

                continue;
            }

            $tenderId = (string) $grant->scope_tender_id;
            if ($tenderId !== '' && $this->tenderStillReaches($account, $projectId, $tenderId)) {
                $reached[$projectId] = ['kind' => 'tender', 'tender_id' => $tenderId];
            }
        }

        ksort($reached);

        return $reached;
    }

    private function tenderStillReaches(CustomerAccount $account, string $projectId, string $tenderId): bool
    {
        if (! DB::table('tender_packages')->where('id', $tenderId)->where('project_id', $projectId)->exists()) {
            return false;
        }
        $project = $this->projects->find($projectId);
        if ($project === null) {
            return false;
        }
        if ($project->ownerCompanyId === $account->company_id) {
            return true;
        }
        $winner = DB::table('tender_letters_of_award')
            ->where('tender_package_id', $tenderId)
            ->whereIn('state', self::AWARDED_STATES)
            ->orderByDesc('awarded_at')
            ->value('company_id');

        return $winner === null || $winner === $account->company_id;
    }
}
