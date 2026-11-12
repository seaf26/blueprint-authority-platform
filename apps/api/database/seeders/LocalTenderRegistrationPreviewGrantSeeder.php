<?php

namespace Database\Seeders;

use App\Modules\Contracts\Seeders\LocalSiteTeamPreviewContractSeeder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Adds least-privilege Tender access to the local Contractor browser preview. */
final class LocalTenderRegistrationPreviewGrantSeeder extends Seeder
{
    private const ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000003';

    private const GRANT_ID = 'e3000000-0000-4000-8000-000000000001';

    private const PREQUALIFICATION_GRANT_ID = 'e3000000-0000-4000-8000-000000000002';

    private const DOCUMENTS_GRANT_ID = 'e3000000-0000-4000-8000-000000000003';

    private const STATUS_GRANT_ID = 'e3000000-0000-4000-8000-000000000004';

    private const OWNER_STATUS_GRANT_ID = 'e3000000-0000-4000-8000-000000000005';

    private const TENDER_ID = 'd98ee275-8ab8-454a-bdc2-91be8b7453f6';

    private const REGISTRATION_ID = '917b24c8-5f1c-4914-bc07-ff32b487ba85';

    private const OWNER_ACCOUNT_ID = LocalSiteTeamPreviewContractSeeder::OWNER_ACCOUNT_ID;

    public function run(): void
    {
        $connection = DB::connection();
        if (! app()->environment('local') || $connection->getDriverName() !== 'mysql'
            || $connection->getDatabaseName() !== 'blueprint_authority_platform_local'
            || ! in_array($connection->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)) {
            throw new RuntimeException('Tender preview access seeding requires APP_ENV=local and the blueprint_authority_platform_local MySQL database.');
        }

        DB::transaction(function (): void {
            $account = DB::table('customer_accounts')->where('id', self::ACCOUNT_ID)->first();
            $identity = DB::table('customer_account_login_identities as i')
                ->join('users as u', 'u.id', '=', 'i.user_id')
                ->where('i.customer_account_id', self::ACCOUNT_ID)
                ->select('u.name', 'u.email')
                ->first();
            $tender = DB::table('tender_packages as p')
                ->join('companies as owner', 'owner.id', '=', 'p.owner_company_id')
                ->where('p.id', self::TENDER_ID)
                ->select('p.project_id', 'p.package_number', 'p.scope_kind', 'p.state', 'p.business_version', 'p.owner_company_id', 'owner.label as owner_label')
                ->first();
            $registration = DB::table('tender_registrations')->where('id', self::REGISTRATION_ID)->first();
            $representative = $registration === null ? null : DB::table('customer_accounts')
                ->where('id', $registration->representative_customer_account_id)
                ->first();

            if ($account === null || $account->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
                || $account->label !== 'Synthetic Site Manager (Synthetic Local Preview)' || $account->status !== 'active'
                || $identity === null || $identity->name !== 'Synthetic Site Manager (Synthetic Local Preview)'
                || $identity->email !== 'preview.contractor@example.test'
                || $tender === null || $tender->package_number !== 'LOCAL-TECH-REVIEW-001'
                || $tender->scope_kind !== 'full_project' || $tender->state !== 'published'
                || (int) $tender->business_version !== 1
                || $tender->owner_company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
                || $tender->owner_label !== 'Local Tender Preview Company'
                || $tender->project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
                || $registration === null || $registration->tender_package_id !== self::TENDER_ID
                || $registration->project_id !== $tender->project_id
                || $registration->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
                || $registration->state !== 'registered'
                || $representative === null || $representative->status !== 'active'
                || $representative->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID) {
                throw new RuntimeException('The exact synthetic Contractor account and published Tender registration were not found unchanged.');
            }

            $this->ensureGrant(self::GRANT_ID, 'contractor-contracts-manager', ['tender.register'], $tender->project_id);
            $this->ensureGrant(self::PREQUALIFICATION_GRANT_ID, 'contractor-contracts-manager', ['tender.prequalification.submit'], $tender->project_id);
            $this->ensureGrant(self::DOCUMENTS_GRANT_ID, 'contractor-estimator', ['tender.documents.read'], $tender->project_id);
            $this->ensureGrant(self::STATUS_GRANT_ID, 'contractor-estimator', ['tender.status.read'], $tender->project_id);
            $this->ensureOwnerStatusGrant($tender->project_id);
        });
    }

    private function ensureOwnerStatusGrant(string $projectId): void
    {
        $owner = DB::table('customer_accounts as account')
            ->join('companies as company', 'company.id', '=', 'account.company_id')
            ->where('account.id', self::OWNER_ACCOUNT_ID)
            ->select('account.company_id', 'account.status', 'company.status as company_status', 'company.company_types')
            ->first();
        if ($owner === null || $owner->company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
            || $owner->status !== 'active' || $owner->company_status !== 'active') {
            throw new RuntimeException('The exact synthetic Owner preview account is not active.');
        }

        $restrictions = ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $existing = DB::table('scoped_access_grants')->where('id', self::OWNER_STATUS_GRANT_ID)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== self::OWNER_ACCOUNT_ID
                || $existing->company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
                || $existing->role_id !== 'owner-procurement-manager'
                || $this->decodeJson($existing->permission_ids) !== ['tender.status.read']
                || $existing->scope_kind !== 'tender' || $existing->scope_company_id !== null
                || $existing->scope_project_id !== $projectId || $existing->scope_tender_id !== self::TENDER_ID
                || $existing->scope_contract_id !== null || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== $restrictions
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || $existing->issuance_kind !== 'ordinary' || $existing->status !== 'active'
                || $existing->revoked_at !== null || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic local Owner Tender status grant ID conflicts with another record.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::OWNER_STATUS_GRANT_ID, 'customer_account_id' => self::OWNER_ACCOUNT_ID,
            'company_id' => LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID,
            'role_id' => 'owner-procurement-manager', 'permission_ids' => json_encode(['tender.status.read'], JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR), 'restrictions' => json_encode($restrictions, JSON_THROW_ON_ERROR),
            'scope_kind' => 'tender', 'scope_company_id' => null, 'scope_project_id' => $projectId,
            'scope_tender_id' => self::TENDER_ID, 'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(), 'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID, 'issuance_kind' => 'ordinary',
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    /** @param list<string> $permissions */
    private function ensureGrant(string $grantId, string $roleId, array $permissions, string $projectId): void
    {
        $restrictions = ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $existing = DB::table('scoped_access_grants')->where('id', $grantId)->first();

        if ($existing !== null) {
            if ($existing->customer_account_id !== self::ACCOUNT_ID
                || $existing->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
                || $existing->role_id !== $roleId
                || $this->decodeJson($existing->permission_ids) !== $permissions
                || $existing->scope_kind !== 'tender' || $existing->scope_company_id !== null
                || $existing->scope_project_id !== $projectId || $existing->scope_tender_id !== self::TENDER_ID
                || $existing->scope_contract_id !== null
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== $restrictions
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || $existing->issuance_kind !== 'ordinary' || $existing->status !== 'active'
                || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic local Tender preview grant ID conflicts with another record.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => $grantId,
            'customer_account_id' => self::ACCOUNT_ID,
            'company_id' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
            'role_id' => $roleId,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode($restrictions, JSON_THROW_ON_ERROR),
            'scope_kind' => 'tender',
            'scope_company_id' => null,
            'scope_project_id' => $projectId,
            'scope_tender_id' => self::TENDER_ID,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'issuance_kind' => 'ordinary',
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function decodeJson(?string $value): mixed
    {
        return $value === null ? null : json_decode($value, true, 512, JSON_THROW_ON_ERROR);
    }
}
