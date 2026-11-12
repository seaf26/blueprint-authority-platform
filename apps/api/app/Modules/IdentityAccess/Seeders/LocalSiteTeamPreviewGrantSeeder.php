<?php

namespace App\Modules\IdentityAccess\Seeders;

use App\Modules\Contracts\Seeders\LocalSiteTeamPreviewContractSeeder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

final class LocalSiteTeamPreviewGrantSeeder extends Seeder
{
    private const GRANT_ID = 'c2000000-0000-4000-8000-000000000005';

    private const CONTRACTOR_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000003';

    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('The Site team preview access grant can only be seeded in the local environment.');
        }

        $account = DB::table('customer_accounts as account')
            ->join('customer_account_login_identities as identity', 'identity.customer_account_id', '=', 'account.id')
            ->join('users as user', 'user.id', '=', 'identity.user_id')
            ->where('account.id', self::CONTRACTOR_ACCOUNT_ID)
            ->select('account.*', 'user.email as login_email')
            ->first();
        $owner = DB::table('customer_accounts')->where('id', LocalSiteTeamPreviewContractSeeder::OWNER_ACCOUNT_ID)->first();
        if ($account === null || $account->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
            || $account->label !== 'Synthetic Site Manager (Synthetic Local Preview)' || $account->status !== 'active'
            || $account->login_email !== 'preview.contractor@example.test' || $owner === null) {
            throw new RuntimeException('Expected synthetic preview contractor and owner accounts were not found.');
        }

        $existing = DB::table('scoped_access_grants')->where('id', self::GRANT_ID)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== $account->id || $existing->scope_contract_id !== LocalSiteTeamPreviewContractSeeder::CONTRACT_ID) {
                throw new RuntimeException('The deterministic local Site team preview grant ID is already used by another record.');
            }

            return;
        }

        $now = now();
        $permissions = ['contract.read', 'site.team.change.request', 'site.team.member.commence'];
        $restrictions = ['phases' => ['Contracts', 'Execution'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['Active']];
        DB::table('scoped_access_grants')->insert([
            'id' => self::GRANT_ID,
            'customer_account_id' => $account->id,
            'company_id' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
            'role_id' => 'contractor-site-manager',
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode($restrictions, JSON_THROW_ON_ERROR),
            'scope_kind' => 'contract',
            'scope_company_id' => null,
            'scope_project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => $owner->id,
            'issuance_kind' => 'ordinary',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('identity_access_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => 'identity.scoped-grant.local-preview-seeded',
            'scoped_access_grant_id' => self::GRANT_ID,
            'actor_customer_account_id' => $owner->id,
            'company_id' => LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID,
            'project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID,
            'tender_id' => null,
            'contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID,
            'metadata' => json_encode(['synthetic' => true, 'reason' => 'Local Site team replacement preview fixture'], JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
