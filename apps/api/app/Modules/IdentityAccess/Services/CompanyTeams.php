<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Authorisation\TeamJobCatalogue;
use Illuminate\Support\Facades\DB;

/**
 * Spec 369 part 1: a company's own team — a size and who does each job — one per company type it has. Anyone in the
 * company reads it; only a company administrator changes it. Saving gives the people named their access in every place
 * the company takes part in (part 2, TeamAccessSync).
 */
final readonly class CompanyTeams
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private OnboardingAdministration $administration,
        private TeamJobCatalogue $catalogue,
        private TeamAccessSync $access,
    ) {}

    /** @return array{status:'available',team:array<string,mixed>}|array{status:'not-found'} */
    public function readOwn(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }

        return ['status' => 'available', 'team' => $this->present(
            (string) $account->company_id,
            $account->company->company_types,
            $this->administration->companyAdministrator($user) !== null,
            (string) $account->id,
        )];
    }

    /**
     * @param  array<string,mixed>  $assignments  job → list of account ids
     * @return array{status:'updated',team:array<string,mixed>,access:array{given:int,removed:int}}|array{status:'denied'|'conflict'|'invalid'}
     */
    public function save(User $user, string $companyType, string $size, array $assignments, int $expectedVersion): array
    {
        return DB::transaction(function () use ($user, $companyType, $size, $assignments, $expectedVersion): array {
            $admin = $this->administration->companyAdministrator($user);
            if ($admin === null) {
                return ['status' => 'denied'];
            }
            $companyId = (string) $admin->company_id;
            $types = $admin->company->company_types;
            $shown = $this->catalogue->shownJobs($companyType, $size);
            if (! in_array($companyType, $types, true) || $shown === [] || array_diff(array_keys($assignments), $shown) !== []) {
                return ['status' => 'invalid'];
            }
            $people = array_keys($this->people($companyId));
            $clean = [];
            foreach ($shown as $job) {
                $ids = $assignments[$job] ?? [];
                if (! is_array($ids) || ! array_is_list($ids) || count($ids) > TeamJobCatalogue::MAX_PEOPLE_PER_JOB
                    || count($ids) !== count(array_unique($ids)) || array_diff($ids, $people) !== []) {
                    return ['status' => 'invalid'];
                }
                $clean[$job] = $ids;
            }

            $key = ['company_id' => $companyId, 'company_type' => $companyType];
            $row = DB::table('company_team_structures')->where($key)->lockForUpdate()->first(['record_version']);
            $current = $row === null ? 0 : (int) $row->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = [
                'team_size' => $size, 'assignments' => json_encode($clean, JSON_THROW_ON_ERROR), 'record_version' => $current + 1,
                'updated_by_customer_account_id' => $admin->id, 'updated_at' => $now,
            ];
            if ($row === null) {
                DB::table('company_team_structures')->insert($key + $values + ['created_at' => $now]);
            } else {
                DB::table('company_team_structures')->where($key)->update($values);
            }

            $access = $this->access->syncCompany($companyId, (string) $admin->id);

            return ['status' => 'updated', 'team' => $this->present($companyId, $types, true, (string) $admin->id), 'access' => $access];
        });
    }

    /**
     * @param  list<string>  $companyTypes
     * @return array<string,mixed>
     */
    private function present(string $companyId, array $companyTypes, bool $canEdit, string $readerAccountId): array
    {
        $people = $this->people($companyId);
        $saved = DB::table('company_team_structures')->where('company_id', $companyId)->get()->keyBy('company_type');
        $teams = [];
        foreach ($companyTypes as $type) {
            if (! $this->catalogue->supports($type)) {
                continue;
            }
            $row = $saved->get($type);
            $stored = $row === null ? [] : (array) json_decode((string) $row->assignments, true);
            $assignments = [];
            foreach (array_keys($this->catalogue->jobs($type)) as $job) {
                // People who left the company are dropped when the team is read.
                $assignments[$job] = array_values(array_filter((array) ($stored[$job] ?? []), static fn ($id): bool => is_string($id) && isset($people[$id])));
            }
            $sizes = [];
            foreach (TeamJobCatalogue::SIZES as $size) {
                $sizes[$size] = ['shown' => $this->catalogue->shownJobs($type, $size), 'folded' => (object) $this->catalogue->foldedJobs($type, $size)];
            }
            $jobs = [];
            foreach ($this->catalogue->jobs($type) as $job => $roleIds) {
                $jobs[] = ['job_id' => $job, 'role_ids' => $roleIds];
            }
            // Part 3: the reader's own jobs (with the jobs folded into them), so the menu can show only their stages.
            $mine = [];
            if ($row !== null && in_array($row->team_size, TeamJobCatalogue::SIZES, true)) {
                $folded = $this->catalogue->foldedJobs($type, (string) $row->team_size);
                foreach ($this->catalogue->shownJobs($type, (string) $row->team_size) as $job) {
                    if (in_array($readerAccountId, $assignments[$job], true)) {
                        $mine = [...$mine, $job, ...array_keys($folded, $job, true)];
                    }
                }
            }
            $teams[] = [
                'company_type' => $type,
                'my_jobs' => array_values(array_unique($mine)),
                'team_size' => $row?->team_size,
                'assignments' => $assignments,
                'record_version' => $row === null ? 0 : (int) $row->record_version,
                'jobs' => $jobs,
                'sizes' => $sizes,
                'different_people' => $this->catalogue->differentPeoplePairs($type),
            ];
        }

        return ['can_edit' => $canEdit, 'people' => array_values($people), 'teams' => $teams];
    }

    /** @return array<string,array{account_id:string,label:string,email:?string}> active accounts of the company, keyed by id */
    private function people(string $companyId): array
    {
        $people = [];
        $rows = DB::table('customer_accounts as account')
            ->leftJoin('customer_account_login_identities as identity', 'identity.customer_account_id', '=', 'account.id')
            ->leftJoin('users as login', 'login.id', '=', 'identity.user_id')
            ->where('account.company_id', $companyId)->where('account.status', 'active')
            ->orderBy('account.label')->limit(500)
            ->get(['account.id', 'account.label', 'login.email']);
        foreach ($rows as $row) {
            $people[(string) $row->id] ??= ['account_id' => (string) $row->id, 'label' => (string) $row->label, 'email' => $row->email];
        }

        return $people;
    }
}
