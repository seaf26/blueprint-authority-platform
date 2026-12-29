<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Models\Company;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Spec 369 part 2: a company's team gets its access by itself. For every place the company takes part in (its own
 * company, projects, tenders, contracts) each person named for a job receives that job's roles there. It runs when the
 * team is saved and when the company joins a new place, and it is safe to run again at any time.
 *
 * It only ever takes back access it gave itself, and only when the person no longer does that job. Access given or
 * removed by hand on the Access page is left alone — that is how a company changes its team for one project.
 */
final readonly class TeamAccessSync
{
    public function __construct(
        private CompanyTeamRoles $teamRoles,
        private CompanyRoleAssignmentOptions $options,
        private ScopedAccessGrantService $grants,
    ) {}

    /**
     * Runs the sync for the given companies once the current database work is saved. A failure here never undoes or
     * blocks the action that caused it.
     */
    public static function later(?string ...$companyIds): void
    {
        $ids = array_values(array_unique(array_filter($companyIds, static fn (?string $id): bool => $id !== null && $id !== '')));
        if ($ids === []) {
            return;
        }
        DB::afterCommit(static function () use ($ids): void {
            foreach ($ids as $id) {
                try {
                    app(self::class)->syncCompany($id);
                } catch (Throwable $exception) {
                    report($exception);
                }
            }
        });
    }

    /** @return array{given:int,removed:int} */
    public function syncCompany(string $companyId, ?string $actorAccountId = null): array
    {
        return DB::transaction(function () use ($companyId, $actorAccountId): array {
            $teams = DB::table('company_team_structures')->where('company_id', $companyId)->lockForUpdate()->get(['updated_by_customer_account_id']);
            $company = Company::query()->find($companyId);
            if ($teams->isEmpty() || $company === null || $company->status !== 'active') {
                return ['given' => 0, 'removed' => 0];
            }
            $actorAccountId ??= $teams->pluck('updated_by_customer_account_id')->filter()->first();
            $ip = request()->ip() ?? '127.0.0.1';

            $active = DB::table('customer_accounts')->where('company_id', $companyId)->where('status', 'active')->pluck('id')->map(static fn ($id): string => (string) $id)->all();
            $rolesByAccount = array_intersect_key($this->teamRoles->forCompany($companyId), array_flip($active));

            $tracked = [];
            foreach (DB::table('company_team_grants')->where('company_id', $companyId)->get() as $row) {
                $tracked[$row->customer_account_id.'|'.$row->role_id.'|'.$row->scope_key] = $row;
            }

            $given = 0;
            $removed = 0;
            foreach ($this->options->places($company, false) as $place) {
                $scopeKey = $place['kind'].':'.($place['contract_id'] ?? $place['tender_id'] ?? $place['project_id'] ?? $place['company_id']);
                foreach ($rolesByAccount as $accountId => $roleIds) {
                    foreach (array_intersect($roleIds, $place['role_ids']) as $roleId) {
                        $key = $accountId.'|'.$roleId.'|'.$scopeKey;
                        $row = $tracked[$key] ?? null;
                        if ($row !== null) {
                            $grant = DB::table('scoped_access_grants')->where('id', $row->scoped_access_grant_id)->first(['status', 'effective_until']);
                            // Taken back by hand for this place, or still running: leave it as it is.
                            if ($grant === null || $grant->status !== 'active' || now()->lessThan($grant->effective_until)) {
                                continue;
                            }
                        }
                        $issued = $this->grants->issueTeamGrant($accountId, $roleId, $place, (string) ($actorAccountId ?? $accountId), $ip);
                        if ($issued === null) {
                            continue;
                        }
                        $now = now();
                        if ($row === null) {
                            DB::table('company_team_grants')->insert([
                                'id' => (string) Str::uuid(), 'company_id' => $companyId, 'customer_account_id' => $accountId, 'role_id' => $roleId,
                                'scope_key' => $scopeKey, 'scoped_access_grant_id' => $issued->id, 'created_at' => $now, 'updated_at' => $now,
                            ]);
                        } else {
                            DB::table('company_team_grants')->where('id', $row->id)->update(['scoped_access_grant_id' => $issued->id, 'updated_at' => $now]);
                        }
                        $given++;
                    }
                }
            }

            // Someone no longer does a job: take back what the team gave them for it, everywhere.
            foreach ($tracked as $row) {
                if (in_array($row->role_id, $rolesByAccount[$row->customer_account_id] ?? [], true)) {
                    continue;
                }
                if ($this->grants->revokeTeamGrant((string) $row->scoped_access_grant_id, (string) ($actorAccountId ?? $row->customer_account_id), $ip)) {
                    $removed++;
                }
                DB::table('company_team_grants')->where('id', $row->id)->delete();
            }

            return ['given' => $given, 'removed' => $removed];
        });
    }
}
