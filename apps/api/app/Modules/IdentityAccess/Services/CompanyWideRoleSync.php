<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Authorisation\ScopedGrantRoleCatalogue;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Owner decision 19 Dec 2026: a role given for the whole company covers every project, tender and contract of that
 * company, existing and future, with the role's ready-made permissions for each. Every covered record gets its own
 * grant (derived_from_grant_id = the whole-company grant), so the rest of the app reads it
 * like any other grant. When the whole-company grant is no longer active, the grants it gave are removed with it.
 *
 * A whole-company role that came from the company's team (spec 369) is left out: TeamAccessSync gives each place itself,
 * and an administrator may take one place back, which this sync would otherwise give again.
 *
 * A company's records: owner company = its projects, tenders and contracts; contractor = the tenders it registered for
 * and the contracts it won; consultant = the projects it is appointed to design and the contracts it supervises.
 */
final readonly class CompanyWideRoleSync
{
    private const RESTRICTIONS = ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];

    public function __construct(
        private ScopedGrantRoleCatalogue $roles,
        private PermittedProjectListProjectionCache $projectProjections,
    ) {}

    public function syncAll(): void
    {
        $companies = DB::table('scoped_access_grants')
            ->where(fn ($query) => $query->where('scope_kind', 'company')->orWhereNotNull('derived_from_grant_id'))
            ->distinct()->pluck('company_id');
        foreach ($companies as $companyId) {
            $this->syncCompany((string) $companyId);
        }
    }

    public function syncCompany(string $companyId): void
    {
        $now = CarbonImmutable::now('UTC');
        $touched = [];
        DB::transaction(function () use ($companyId, $now, &$touched): void {
            $types = json_decode((string) DB::table('companies')->where('id', $companyId)->value('company_types'), true);
            $types = is_array($types) ? array_values(array_filter($types, 'is_string')) : [];
            $sources = DB::table('scoped_access_grants')->where('company_id', $companyId)->where('scope_kind', 'company')
                ->where('status', 'active')->whereNull('derived_from_grant_id')
                ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
                ->whereNotExists(fn ($query) => $query->from('company_team_grants')
                    ->whereColumn('company_team_grants.scoped_access_grant_id', 'scoped_access_grants.id'))
                ->get();
            $activeIds = $sources->pluck('id')->map(fn ($id): string => (string) $id)->all();

            // Remove what a whole-company role gave once that role is gone.
            $stale = DB::table('scoped_access_grants')->where('company_id', $companyId)->whereNotNull('derived_from_grant_id')
                ->where('status', 'active')->whereNotIn('derived_from_grant_id', $activeIds === [] ? [''] : $activeIds)->get(['id', 'customer_account_id']);
            foreach ($stale as $grant) {
                DB::table('scoped_access_grants')->where('id', $grant->id)->update([
                    'status' => 'revoked', 'revoked_at' => $now, 'updated_at' => $now,
                    'record_version' => DB::raw('record_version + 1'), 'grant_version' => DB::raw('grant_version + 1'),
                ]);
                $touched[(string) $grant->customer_account_id] = true;
            }
            if ($sources->isEmpty()) {
                return;
            }

            $targets = $this->targets($companyId);
            $existing = [];
            foreach (DB::table('scoped_access_grants')->where('company_id', $companyId)->where('status', 'active')
                ->whereIn('scope_kind', ['project', 'tender', 'contract'])
                ->get(['customer_account_id', 'role_id', 'scope_kind', 'scope_project_id', 'scope_tender_id', 'scope_contract_id']) as $grant) {
                $existing[implode('|', [$grant->customer_account_id, $grant->role_id, $grant->scope_kind, $grant->scope_project_id, $grant->scope_tender_id, $grant->scope_contract_id])] = true;
            }

            foreach ($sources as $source) {
                foreach (['project', 'tender', 'contract'] as $kind) {
                    if (! $this->roles->supports((string) $source->role_id, $kind, $types)) {
                        continue;
                    }
                    $permissions = $this->roles->defaultPermissions((string) $source->role_id, $kind);
                    if ($permissions === []) {
                        continue;
                    }
                    foreach ($targets[$kind] as $target) {
                        $key = implode('|', [$source->customer_account_id, $source->role_id, $kind, $target['project'], $target['tender'], $target['contract']]);
                        if (isset($existing[$key])) {
                            continue;
                        }
                        $existing[$key] = true;
                        DB::table('scoped_access_grants')->insert([
                            'id' => (string) Str::uuid(), 'customer_account_id' => $source->customer_account_id, 'company_id' => $companyId,
                            'role_id' => $source->role_id, 'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
                            'context' => json_encode([], JSON_THROW_ON_ERROR), 'restrictions' => json_encode(self::RESTRICTIONS, JSON_THROW_ON_ERROR),
                            'scope_kind' => $kind, 'scope_company_id' => null, 'scope_project_id' => $target['project'],
                            'scope_tender_id' => $target['tender'], 'scope_contract_id' => $target['contract'],
                            'effective_from' => $now, 'effective_until' => $source->effective_until,
                            'grantor_customer_account_id' => $source->grantor_customer_account_id ?? $source->customer_account_id, 'grant_version' => 1, 'record_version' => 1,
                            'status' => 'active', 'issuance_kind' => 'ordinary', 'derived_from_grant_id' => $source->id,
                            'created_at' => $now, 'updated_at' => $now,
                        ]);
                        $touched[(string) $source->customer_account_id] = true;
                    }
                }
            }
        });
        foreach (array_keys($touched) as $accountId) {
            $this->projectProjections->invalidateCustomerAccount($accountId);
        }
    }

    /** @return array{project:list<array{project:string,tender:null,contract:null}>,tender:list<array{project:string,tender:string,contract:null}>,contract:list<array{project:string,tender:null,contract:string}>} */
    private function targets(string $companyId): array
    {
        $projects = DB::table('projects')->where('owner_company_id', $companyId)->pluck('id')
            ->merge(DB::table('design_appointments')->where('consultant_company_id', $companyId)->where('status', 'active')->pluck('project_id'));
        $tenders = DB::table('tender_packages')->where('owner_company_id', $companyId)->get(['id', 'project_id'])
            ->merge(DB::table('tender_registrations')->where('company_id', $companyId)->where('state', 'registered')
                ->get(['tender_package_id as id', 'project_id']));
        $contracts = DB::table('contracts')->where(fn ($query) => $query->where('owner_company_id', $companyId)->orWhere('awarded_company_id', $companyId))
            ->get(['id', 'project_id'])
            ->merge(DB::table('execution_appointments')->where('company_id', $companyId)->where('status', 'active')->get(['contract_id as id', 'project_id']));

        $unique = static function (iterable $rows, callable $map): array {
            $out = [];
            foreach ($rows as $row) {
                $item = $map($row);
                $out[implode('|', $item)] = $item;
            }

            return array_values($out);
        };

        return [
            'project' => $unique($projects, static fn ($id): array => ['project' => (string) $id, 'tender' => null, 'contract' => null]),
            'tender' => $unique($tenders, static fn ($row): array => ['project' => (string) $row->project_id, 'tender' => (string) $row->id, 'contract' => null]),
            'contract' => $unique($contracts, static fn ($row): array => ['project' => (string) $row->project_id, 'tender' => null, 'contract' => (string) $row->id]),
        ];
    }
}
