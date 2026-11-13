<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Seeder;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Storage;
use RuntimeException;

/** Synthetic Owner, Contractor and committee data for the local Tender preview only. */
final class LocalTenderModulePreviewSeeder extends Seeder
{
    private const OWNER_COMPANY = '6df56d0f-d322-4fd6-88cb-2cad446ad643';

    private const PLATFORM_COMPANY = 'e3000000-0000-4000-8000-000000000720';

    private const CONTRACTOR_COMPANY = '8e6bc48a-909d-4a04-b682-34b4e27979e5';

    private const QUALIFIED_CONTRACTOR_COMPANY = 'e3000000-0000-4000-8000-000000000700';

    private const CONSULTANT_EVALUATOR_COMPANY = 'e3000000-0000-4000-8000-000000000711';

    private const OWNER_ACCOUNT = 'd3ff46d0-ec08-4728-973a-b863b3424d25';

    private const PLATFORM_ACCOUNT = 'e3000000-0000-4000-8000-000000000721';

    private const PLATFORM_GRANTOR_ACCOUNT = 'e3000000-0000-4000-8000-000000000723';

    private const OWNER_EVALUATOR_ACCOUNT = 'e3000000-0000-4000-8000-000000000724';

    private const CONTRACTOR_ACCOUNT = 'c3000000-0000-4000-8000-000000000003';

    private const QUALIFIED_CONTRACTOR_ACCOUNT = 'e3000000-0000-4000-8000-000000000701';

    private const CONSULTANT_EVALUATOR_ACCOUNT = 'e3000000-0000-4000-8000-000000000712';

    private const DESIGN_PROJECT_DIRECTOR_COMPANY = 'c4100000-0000-4000-8000-000000000001';

    private const DESIGN_PROJECT_DIRECTOR_ACCOUNT = 'c4100000-0000-4000-8000-000000000015';

    private const DESIGN_PROJECT_DIRECTOR_APPOINTMENT = 'c4100000-0000-4000-8000-000000000017';

    private const COMMITTEE_ACCOUNT = 'e3000000-0000-4000-8000-000000000010';

    private const PROJECT = 'fb2d6a10-59f9-4ed7-9e02-471d263e8877';

    private const TENDER = 'd98ee275-8ab8-454a-bdc2-91be8b7453f6';

    private const REGISTRATION = '917b24c8-5f1c-4914-bc07-ff32b487ba85';

    private const QUALIFIED_REGISTRATION = 'e3000000-0000-4000-8000-000000000702';

    private const WORK_FIELD = 'e3000000-0000-4000-8000-000000000020';

    private const EVALUATION_CONFIG = 'e3000000-0000-4000-8000-000000000030';

    private const QUALIFICATION_STANDARD = 'e3000000-0000-4000-8000-000000000050';

    private const QUALIFICATION_ATTEMPT = 'e3000000-0000-4000-8000-000000000051';

    private const BID_DRAFT = 'e3000000-0000-4000-8000-000000000052';

    private const QUALIFIED_ATTEMPT = 'e3000000-0000-4000-8000-000000000703';

    private const QUALIFIED_DECISION = 'e3000000-0000-4000-8000-000000000704';

    private const QUALIFIED_BID_DRAFT = 'e3000000-0000-4000-8000-000000000705';

    private const QUALIFIED_TECHNICAL_FILE = 'e3000000-0000-4000-8000-000000000706';

    private const QUALIFIED_CV_FILE = 'e3000000-0000-4000-8000-000000000707';

    private const QUALIFIED_TEAM_MEMBER = 'e3000000-0000-4000-8000-000000000710';

    private const ALTERNATIVE_TENDER = 'e3000000-0000-4000-8000-000000000800';

    private const ALTERNATIVE_REGISTRATION = 'e3000000-0000-4000-8000-000000000801';

    private const ALTERNATIVE_QUALIFICATION_ATTEMPT = 'e3000000-0000-4000-8000-000000000802';

    private const ALTERNATIVE_QUALIFICATION_DECISION = 'e3000000-0000-4000-8000-000000000803';

    private const ALTERNATIVE_BID_DRAFT = 'e3000000-0000-4000-8000-000000000804';

    private const ALTERNATIVE_TECHNICAL_FILE = 'e3000000-0000-4000-8000-000000000805';

    private const ALTERNATIVE_EVALUATION_CONFIG = 'e3000000-0000-4000-8000-000000000806';

    private const ALTERNATIVE_COMMITTEE_MEMBER = 'e3000000-0000-4000-8000-000000000807';

    private const ALTERNATIVE_CONTRACTOR_GRANT = 'e3000000-0000-4000-8000-000000000808';

    private const ALTERNATIVE_DIRECTOR_GRANT = 'e3000000-0000-4000-8000-000000000809';

    private const ALTERNATIVE_COMMITTEE_GRANT = 'e3000000-0000-4000-8000-000000000810';

    private const ALTERNATIVE_QUALIFICATION_FILE = 'e3000000-0000-4000-8000-000000000812';

    private const ALTERNATIVE_QUALIFICATION_EVIDENCE = 'e3000000-0000-4000-8000-000000000813';

    private const ALTERNATIVE_BID_EVIDENCE = 'e3000000-0000-4000-8000-000000000814';

    private const ALTERNATIVE_PREQUALIFICATION_CONFIG = 'e3000000-0000-4000-8000-000000000815';

    private const ALTERNATIVE_DIRECTOR_MEMBER = 'e3000000-0000-4000-8000-000000000817';

    public function run(): void
    {
        $this->guardLocalDatabase();
        $password = Env::get('SITE_PREVIEW_PASSWORD');
        $ownerEmail = Env::get('LOCAL_PREVIEW_OWNER_EMAIL');
        $clientId = Env::get('LOCAL_PREVIEW_PASSPORT_CLIENT_ID');
        $clientSecret = Env::get('LOCAL_PREVIEW_PASSPORT_CLIENT_SECRET');

        if (! is_string($password) || strlen($password) < 16
            || ! is_string($ownerEmail) || ! preg_match('/^[^\s@]+@(?:[a-z0-9-]+\.)*test$/i', $ownerEmail)
            || ! is_string($clientId) || ! preg_match('/^[0-9a-f-]{36}$/i', $clientId)
            || ! is_string($clientSecret) || $clientSecret === '') {
            throw new RuntimeException('Local Tender preview requires a local preview password, synthetic Owner email, and the configured BFF OAuth client values.');
        }

        DB::transaction(function () use ($password, $ownerEmail, $clientId, $clientSecret): void {
            $this->ensureCompany(self::OWNER_COMPANY, 'Local Tender Preview Company', ['Client', 'Owner']);
            $this->ensureCompany(self::PLATFORM_COMPANY, 'Synthetic Local Preview Platform', ['Platform']);
            $this->ensureCompany(self::CONTRACTOR_COMPANY, 'Synthetic Tender Preview Contractor', ['Contractor']);
            $this->ensureCompany(self::QUALIFIED_CONTRACTOR_COMPANY, 'Synthetic Qualified Tender Preview Contractor', ['Contractor']);
            $this->ensureCompany(self::CONSULTANT_EVALUATOR_COMPANY, 'Synthetic Tender Consultant Preview Company', ['Consultant']);
            $this->ensureProjectAndAccounts($password, $ownerEmail);
            $this->ensurePlatformGrantorAccount();
            $this->ensureAccount(self::PLATFORM_ACCOUNT, self::PLATFORM_COMPANY, 'Synthetic Platform Tender Operations', 'preview.platform-tender-operations@example.test', $password);
            $this->ensureAccount(self::OWNER_EVALUATOR_ACCOUNT, self::OWNER_COMPANY, 'Synthetic Owner Technical Evaluator', 'preview.owner-technical-evaluator@example.test', $password);
            $this->ensureAccount(self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY, 'Synthetic Site Manager (Synthetic Local Preview)', 'preview.contractor@example.test', $password);
            $this->ensureAccount(self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_CONTRACTOR_COMPANY, 'Synthetic Qualified Tender Bidder', 'preview.qualified-contractor@example.test', $password);
            $this->ensureAccount(self::CONSULTANT_EVALUATOR_ACCOUNT, self::CONSULTANT_EVALUATOR_COMPANY, 'Synthetic Tender Consultant Evaluator', 'preview.tender-consultant@example.test', $password);
            $this->ensureAccount(self::COMMITTEE_ACCOUNT, self::OWNER_COMPANY, 'Synthetic Tender Committee Member', 'preview.tender-committee@example.test', $password);
            $this->ensureOAuthClient($clientId, $clientSecret);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000101', self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'owner-procurement-manager', ['tender.status.read', 'tender.opening.configure', 'tender.opening.attend'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000109', self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'owner-procurement-manager', ['tender.evaluation.configure', 'tender.award.approve'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000102', self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY, 'contractor-contracts-manager', ['tender.register', 'tender.prequalification.submit', 'tender.bid.draft.write'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000103', self::CONTRACTOR_ACCOUNT, self::CONTRACTOR_COMPANY, 'contractor-estimator', ['tender.documents.read', 'tender.status.read'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000104', self::COMMITTEE_ACCOUNT, self::OWNER_COMPANY, 'owner-tender-committee-member', ['tender.evaluation.score', 'tender.opening.attend'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000105', self::COMMITTEE_ACCOUNT, self::OWNER_COMPANY, 'owner-tender-committee-chair', ['tender.opening.attend'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000106', self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'owner-technical-evaluator', ['tender.prequalification.evaluate'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000107', self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_CONTRACTOR_COMPANY, 'contractor-contracts-manager', ['tender.register', 'tender.prequalification.submit', 'tender.bid.draft.write'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000108', self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_CONTRACTOR_COMPANY, 'contractor-estimator', ['tender.documents.read', 'tender.status.read', 'tender.addendum.acknowledge', 'tender.bid.submit'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000110', self::CONSULTANT_EVALUATOR_ACCOUNT, self::CONSULTANT_EVALUATOR_COMPANY, 'design-project-director', ['tender.evaluation.score'], []);
            $this->ensureGrant('e3000000-0000-4000-8000-000000000725', self::OWNER_EVALUATOR_ACCOUNT, self::OWNER_COMPANY, 'owner-technical-evaluator', ['tender.prequalification.evaluate', 'tender.evaluation.score'], []);
            $this->ensurePlatformTenderOperationsGrant();
            $this->ensureTender();
            $this->ensureEvaluationConfiguration();
            $this->ensureOpeningConfiguration();
            $this->ensureRegistration();
            $this->ensureQualificationStandard();
            $this->ensureSyntheticDocumentsAndBid();
            $this->ensureQualifiedBidderPreview();
            $designAppointment = DB::table('design_appointments')->where('id', self::DESIGN_PROJECT_DIRECTOR_APPOINTMENT)->first();
            $designAppointmentRoles = $designAppointment === null ? [] : $this->json($designAppointment->authorised_role_ids);
            if ($designAppointment !== null && $designAppointment->status === 'active'
                && $designAppointment->effective_from !== null && $designAppointment->effective_until !== null
                && ! \Illuminate\Support\Carbon::parse($designAppointment->effective_from)->isFuture()
                && \Illuminate\Support\Carbon::parse($designAppointment->effective_until)->isFuture()
                && is_array($designAppointmentRoles) && in_array('design-project-director', $designAppointmentRoles, true)) {
                $this->ensureAlternativeTenderPreview();
            }
        });
    }

    private function guardLocalDatabase(): void
    {
        $connection = DB::connection();
        if (! app()->environment('local') || $connection->getDriverName() !== 'mysql'
            || $connection->getDatabaseName() !== 'blueprint_authority_platform_local'
            || ! in_array($connection->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)) {
            throw new RuntimeException('Local Tender preview seeding is restricted to the loopback blueprint_authority_platform_local MySQL database.');
        }
    }

    private function ensureCompany(string $id, string $label, array $types): void
    {
        $existing = DB::table('companies')->where('id', $id)->first();
        if ($existing !== null) {
            if ($existing->label !== $label || ! $this->sameJson($existing->company_types, $types) || $existing->status !== 'active') {
                throw new RuntimeException('A deterministic Tender preview company ID is already used by a different record.');
            }

            return;
        }
        DB::table('companies')->insert(['id' => $id, 'label' => $label, 'company_types' => json_encode($types, JSON_THROW_ON_ERROR), 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function ensureProjectAndAccounts(string $password, string $ownerEmail): void
    {
        $this->ensureAccount(self::OWNER_ACCOUNT, self::OWNER_COMPANY, 'Local Tender Preview Account', $ownerEmail, $password);
        $project = DB::table('projects')->where('id', self::PROJECT)->first();
        $ownerUserId = DB::table('customer_account_login_identities as identity')->join('users as user', 'user.id', '=', 'identity.user_id')->where('identity.customer_account_id', self::OWNER_ACCOUNT)->value('user.id');
        if (! $ownerUserId) {
            throw new RuntimeException('The synthetic Owner login identity could not be created.');
        }
        if ($project !== null) {
            if ($project->owner_company_id !== self::OWNER_COMPANY || $project->label !== 'Local Tender Preview Project') {
                throw new RuntimeException('The deterministic Tender preview project ID is already used by another record.');
            }

            return;
        }
        DB::table('projects')->insert([
            'id' => self::PROJECT, 'label' => 'Local Tender Preview Project', 'owner_company_id' => self::OWNER_COMPANY,
            'creator_customer_user_id' => $ownerUserId, 'status' => 'active', 'record_version' => 1, 'business_revision' => 1,
            'settings_version' => 1, 'timezone' => 'Africa/Cairo', 'currency' => 'EGP', 'settings_source_refs' => '[]',
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ensureAccount(string $accountId, string $companyId, string $name, string $email, string $password): void
    {
        $account = DB::table('customer_accounts')->where('id', $accountId)->first();
        if ($account === null) {
            DB::table('customer_accounts')->insert(['id' => $accountId, 'company_id' => $companyId, 'label' => $name, 'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now()]);
        } elseif ($account->company_id !== $companyId || $account->label !== $name || $account->status !== 'active') {
            throw new RuntimeException('A deterministic Tender preview account ID is already used by a different record.');
        }

        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', $accountId)->first();
        $user = User::query()->where('email', $email)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id || $user->name !== $name) {
                throw new RuntimeException('A Tender preview login email is linked to a different synthetic account.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if ($user !== null) {
            throw new RuntimeException('A Tender preview login email already exists without its expected account link.');
        }
        $user = User::query()->create(['name' => $name, 'email' => $email, 'password' => Hash::make($password)]);
        DB::table('customer_account_login_identities')->insert(['customer_account_id' => $accountId, 'user_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function ensureOAuthClient(string $clientId, string $clientSecret): void
    {
        $client = DB::table('oauth_clients')->where('id', $clientId)->first();
        if ($client !== null) {
            $grantTypes = $this->json($client->grant_types) ?? [];
            if ($client->revoked || $client->provider !== 'users' || ! in_array('password', $grantTypes, true)
                || ! is_string($client->secret) || ! Hash::check($clientSecret, $client->secret)) {
                throw new RuntimeException('The configured BFF OAuth client ID conflicts with a different or revoked client.');
            }
            if (! in_array('refresh_token', $grantTypes, true)) {
                if ($grantTypes !== ['password']) {
                    throw new RuntimeException('The configured BFF OAuth client has unexpected grant types.');
                }
                DB::table('oauth_clients')->where('id', $clientId)->update([
                    'grant_types' => json_encode(['password', 'refresh_token'], JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                ]);
            }

            return;
        }
        DB::table('oauth_clients')->insert([
            'id' => $clientId, 'owner_type' => null, 'owner_id' => null, 'name' => 'Local BFF Preview Client',
            'secret' => Hash::make($clientSecret), 'provider' => 'users', 'redirect_uris' => json_encode([], JSON_THROW_ON_ERROR),
            'grant_types' => json_encode(['password', 'refresh_token'], JSON_THROW_ON_ERROR), 'revoked' => false, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ensureGrant(string $id, string $accountId, string $companyId, string $role, array $permissions, array $context): void
    {
        $scope = ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $now = now();
        $row = [
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR), 'scope_kind' => 'tender', 'scope_company_id' => null,
            'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::TENDER, 'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(), 'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null, 'created_at' => $now, 'updated_at' => $now,
        ];
        if (Schema::hasColumn('scoped_access_grants', 'context')) {
            $row['context'] = json_encode($context, JSON_THROW_ON_ERROR);
        }
        if (Schema::hasColumn('scoped_access_grants', 'restrictions')) {
            $row['restrictions'] = json_encode($scope, JSON_THROW_ON_ERROR);
        }
        $existing = DB::table('scoped_access_grants')->where('id', $id)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== $accountId || $existing->company_id !== $companyId || $existing->role_id !== $role
                || $existing->scope_kind !== 'tender' || $existing->scope_company_id !== null
                || $existing->scope_project_id !== self::PROJECT || $existing->scope_tender_id !== self::TENDER
                || $existing->scope_contract_id !== null || $existing->status !== 'active') {
                throw new RuntimeException('A deterministic Tender preview access grant ID conflicts with another record.');
            }

            if (! $this->sameJson($existing->permission_ids, $permissions)) {
                $existingPermissions = $this->json($existing->permission_ids);
                $removableGatedPermissions = match ($id) {
                    'e3000000-0000-4000-8000-000000000105' => ['tender.bid.open'],
                    default => [],
                };
                $removedPermissions = is_array($existingPermissions) ? array_values(array_diff($existingPermissions, $permissions)) : [];
                if ($removableGatedPermissions === [] || ! is_array($existingPermissions)
                    || array_diff($permissions, $existingPermissions) !== []
                    || $removedPermissions === [] || array_diff($removedPermissions, $removableGatedPermissions) !== []) {
                    throw new RuntimeException('A deterministic Tender preview access grant ID conflicts with another record.');
                }

                DB::table('scoped_access_grants')->where('id', $id)->update([
                    'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
                    'grant_version' => ((int) $existing->grant_version) + 1,
                    'record_version' => ((int) $existing->record_version) + 1,
                    'updated_at' => $now,
                ]);
            }

            return;
        }
        DB::table('scoped_access_grants')->insert($row);
    }

    private function ensurePlatformTenderOperationsGrant(): void
    {
        $id = 'e3000000-0000-4000-8000-000000000722';
        $scope = ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $existing = DB::table('scoped_access_grants')->where('id', $id)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== self::PLATFORM_ACCOUNT || $existing->company_id !== self::PLATFORM_COMPANY
                || $existing->role_id !== 'platform-tender-operations' || $existing->scope_kind !== 'company'
                || $existing->scope_company_id !== self::PLATFORM_COMPANY || $existing->scope_project_id !== null
                || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->status !== 'active' || $existing->issuance_kind !== 'platform-protected-admin'
                || $existing->grantor_customer_account_id !== self::PLATFORM_GRANTOR_ACCOUNT
                || ! $this->sameJson($existing->permission_ids, ['tender.setup.manage'])
                || ! $this->sameJson($existing->context, []) || ! $this->sameJson($existing->restrictions, $scope)) {
                throw new RuntimeException('The deterministic Platform Tender preview grant conflicts with another record.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => $id, 'customer_account_id' => self::PLATFORM_ACCOUNT, 'company_id' => self::PLATFORM_COMPANY,
            'role_id' => 'platform-tender-operations', 'permission_ids' => json_encode(['tender.setup.manage'], JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR), 'restrictions' => json_encode($scope, JSON_THROW_ON_ERROR),
            'scope_kind' => 'company', 'scope_company_id' => self::PLATFORM_COMPANY, 'scope_project_id' => null,
            'scope_tender_id' => null, 'scope_contract_id' => null, 'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2), 'grantor_customer_account_id' => self::PLATFORM_GRANTOR_ACCOUNT,
            'issuance_kind' => 'platform-protected-admin', 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null, 'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    private function ensurePlatformGrantorAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::PLATFORM_GRANTOR_ACCOUNT)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::PLATFORM_COMPANY
                || $existing->label !== 'Synthetic Local Preview Platform Grantor'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Platform Tender preview grantor conflicts with another account.');
            }

            return;
        }

        DB::table('customer_accounts')->insert([
            'id' => self::PLATFORM_GRANTOR_ACCOUNT, 'company_id' => self::PLATFORM_COMPANY,
            'label' => 'Synthetic Local Preview Platform Grantor', 'status' => 'active', 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ensureTender(): void
    {
        $field = DB::table('tender_work_fields')->where('id', self::WORK_FIELD)->first();
        if ($field === null) {
            DB::table('tender_work_fields')->insert(['id' => self::WORK_FIELD, 'code' => 'local-preview-construction', 'label' => 'Local preview construction', 'active' => true, 'created_at' => now(), 'updated_at' => now()]);
        } elseif ($field->code !== 'local-preview-construction') {
            throw new RuntimeException('The deterministic Tender preview work-field ID conflicts with another record.');
        }

        $existing = DB::table('tender_packages')->where('id', self::TENDER)->first();
        if ($existing === null) {
            DB::table('tender_packages')->insert([
                'id' => self::TENDER, 'project_id' => self::PROJECT, 'work_field_id' => self::WORK_FIELD, 'owner_company_id' => self::OWNER_COMPANY,
                'package_number' => 'LOCAL-TECH-REVIEW-001', 'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published',
                'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::OWNER_ACCOUNT,
                'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'local-preview-tender-issue-001',
                'command_fingerprint' => hash('sha256', 'local-preview-tender-issue-001'), 'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($existing->project_id !== self::PROJECT || $existing->owner_company_id !== self::OWNER_COMPANY
            || $existing->package_number !== 'LOCAL-TECH-REVIEW-001' || $existing->state !== 'published') {
            throw new RuntimeException('The deterministic Tender preview package ID conflicts with another record.');
        }

        $config = DB::table('tender_prequalification_configurations')->where('tender_package_id', self::TENDER)->first();
        if ($config === null) {
            $required = ['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'];
            $expires = ['companyRegistration' => true, 'projectHistory' => false, 'employeeCount' => false, 'equipment' => false, 'financialStatements' => true, 'solvencyLetter' => true];
            DB::table('tender_prequalification_configurations')->insert([
                'id' => 'e3000000-0000-4000-8000-000000000021', 'tender_package_id' => self::TENDER,
                'initial_deadline' => now()->addDays(7), 'resubmission_deadline' => now()->addDays(10),
                'resubmission_rule' => 'after_fail_until_deadline', 'clarification_deadline' => now()->addDays(8),
                'bid_deadline' => now()->addDays(21), 'opening_at' => now()->addDays(22), 'bid_bond_required' => false,
                'bid_bond_requirement_text' => null, 'required_evidence_kinds' => json_encode($required, JSON_THROW_ON_ERROR),
                'required_evidence_formats' => json_encode(array_fill_keys($required, ['application/pdf']), JSON_THROW_ON_ERROR),
                'required_evidence_expiry' => json_encode($expires, JSON_THROW_ON_ERROR),
                'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(),
            ]);
        }
    }

    private function ensureEvaluationConfiguration(): void
    {
        $config = DB::table('tender_evaluation_configurations')->where('id', self::EVALUATION_CONFIG)->first();
        if ($config !== null && ($config->tender_package_id !== self::TENDER
            || (int) $config->business_version !== 1
            || (int) $config->package_business_version !== 1)) {
            throw new RuntimeException('The deterministic Tender preview evaluation configuration conflicts with another record.');
        }
        if ($config === null) {
            DB::table('tender_evaluation_configurations')->insert([
                'id' => self::EVALUATION_CONFIG, 'tender_package_id' => self::TENDER, 'business_version' => 1,
                'package_business_version' => 1, 'amendment_allowed' => false, 'criteria_addendum_id' => null,
                'command_id' => 'local-preview-evaluation-config-001', 'command_fingerprint' => hash('sha256', 'local-preview-evaluation-config-001'),
                'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now(),
            ]);
            foreach ([['methodology', 'Execution methodology', 60.0], ['team-capacity', 'Proposed team capacity', 40.0]] as [$key, $label, $weight]) {
                DB::table('tender_evaluation_criteria')->insert([
                    'id' => 'e3000000-0000-4000-8000-00000000003'.($key === 'methodology' ? '1' : '2'),
                    'configuration_id' => self::EVALUATION_CONFIG, 'criterion_key' => $key, 'category' => 'technical',
                    'label' => $label, 'weight' => $weight, 'minimum_score' => 0, 'maximum_score' => 5,
                    'evidence_required' => true, 'created_at' => now(),
                ]);
            }
            DB::table('tender_evaluation_committee_members')->insert(['id' => 'e3000000-0000-4000-8000-000000000033', 'configuration_id' => self::EVALUATION_CONFIG, 'customer_account_id' => self::COMMITTEE_ACCOUNT, 'role_reference' => 'owner-tender-committee-member', 'created_at' => now()]);
        }

        $member = DB::table('tender_evaluation_committee_members')
            ->where('configuration_id', self::EVALUATION_CONFIG)
            ->where('customer_account_id', self::CONSULTANT_EVALUATOR_ACCOUNT)
            ->first();
        if ($member === null) {
            $memberId = 'e3000000-0000-4000-8000-000000000034';
            if (DB::table('tender_evaluation_committee_members')->where('id', $memberId)->exists()) {
                throw new RuntimeException('The local Tender Consultant evaluator membership ID conflicts with another committee member.');
            }
            DB::table('tender_evaluation_committee_members')->insert([
                'id' => $memberId,
                'configuration_id' => self::EVALUATION_CONFIG,
                'customer_account_id' => self::CONSULTANT_EVALUATOR_ACCOUNT,
                'role_reference' => 'design-project-director',
                'created_at' => now(),
            ]);
        } elseif ($member->id !== 'e3000000-0000-4000-8000-000000000034'
            || $member->role_reference !== 'design-project-director') {
            throw new RuntimeException('The local Tender Consultant evaluator committee membership conflicts with its expected preview identity.');
        }
    }

    private function ensureOpeningConfiguration(): void
    {
        $configurationId = 'e3000000-0000-4000-8000-000000000043';
        $commandId = 'local-preview-opening-config-002';
        $existing = DB::table('tender_opening_configurations')->where('id', $configurationId)->first();
        if ($existing !== null) {
            if ($existing->tender_package_id !== self::TENDER || (int) $existing->business_version !== 2
                || $existing->chair_customer_account_id !== self::COMMITTEE_ACCOUNT
                || (int) $existing->required_attendance !== 1
                || $existing->command_id !== $commandId
                || $existing->configured_by_customer_account_id !== self::OWNER_ACCOUNT
                || $existing->opening_at === null) {
                throw new RuntimeException('The deterministic Tender preview opening configuration ID conflicts with another record.');
            }

            $members = DB::table('tender_opening_committee_members')->where('opening_configuration_id', $configurationId)->get();
            if ($members->count() !== 1 || $members[0]->customer_account_id !== self::COMMITTEE_ACCOUNT
                || $members[0]->role_reference !== 'owner-tender-committee-chair') {
                throw new RuntimeException('The deterministic Tender preview opening committee conflicts with its authorized chair.');
            }

            return;
        }
        DB::table('tender_opening_configurations')->insert([
            'id' => $configurationId, 'tender_package_id' => self::TENDER, 'business_version' => 2,
            'command_id' => $commandId, 'command_fingerprint' => hash('sha256', $commandId),
            'chair_customer_account_id' => self::COMMITTEE_ACCOUNT, 'required_attendance' => 1,
            'opening_at' => now()->addDays(22), 'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(),
        ]);
        DB::table('tender_opening_committee_members')->insert([
            ['id' => 'e3000000-0000-4000-8000-000000000044', 'opening_configuration_id' => $configurationId, 'customer_account_id' => self::COMMITTEE_ACCOUNT, 'role_reference' => 'owner-tender-committee-chair', 'created_at' => now()],
        ]);
    }

    private function ensureRegistration(): void
    {
        $existing = DB::table('tender_registrations')->where('id', self::REGISTRATION)->first();
        if ($existing !== null) {
            if ($existing->tender_package_id !== self::TENDER || $existing->company_id !== self::CONTRACTOR_COMPANY || $existing->state !== 'registered') {
                throw new RuntimeException('The deterministic Tender preview registration ID conflicts with another record.');
            }

            return;
        }
        DB::table('tender_registrations')->insert([
            'id' => self::REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
            'company_id' => self::CONTRACTOR_COMPANY, 'representative_customer_account_id' => self::CONTRACTOR_ACCOUNT,
            'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
            'command_id' => 'local-preview-registration-001', 'command_fingerprint' => hash('sha256', 'local-preview-registration-001'),
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    /**
     * Seed an isolated, completed technical-only preview path. This intentionally
     * does not create a financial-envelope record or financial contents: the
     * production command keeps that requirement, while this local fixture uses
     * the nullable historical reference to demonstrate the protected technical
     * receipt and review path without simulating an opening or commercial bid.
     */
    private function ensureQualifiedBidderPreview(): void
    {
        $registration = DB::table('tender_registrations')->where('id', self::QUALIFIED_REGISTRATION)->first();
        if ($registration === null) {
            DB::table('tender_registrations')->insert([
                'id' => self::QUALIFIED_REGISTRATION, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'representative_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'state' => 'registered', 'business_version' => 1, 'record_version' => 2,
                'command_id' => 'local-preview-qualified-registration-001', 'command_fingerprint' => hash('sha256', 'local-preview-qualified-registration-001'),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($registration->tender_package_id !== self::TENDER || $registration->project_id !== self::PROJECT
            || $registration->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY
            || $registration->representative_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || $registration->state !== 'registered' || (int) $registration->business_version !== 1
            || (int) $registration->record_version !== 2) {
            throw new RuntimeException('The deterministic qualified Tender preview registration ID conflicts with another record.');
        }

        $requiredEvidence = [
            ['companyRegistration', true], ['projectHistory', false], ['employeeCount', false], ['equipment', false],
            ['financialStatements', true], ['solvencyLetter', true],
        ];
        $pins = [];
        foreach ($requiredEvidence as $index => [$kind, $expires]) {
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 720 + $index);
            $this->ensureFileVersion(
                $fileVersionId,
                'Qualified bidder qualification '.$kind.'.pdf',
                self::QUALIFIED_CONTRACTOR_COMPANY,
                self::QUALIFIED_CONTRACTOR_ACCOUNT,
                self::QUALIFIED_REGISTRATION,
                'tender.prequalification-evidence',
                $kind,
                $expires,
            );
            $expiresAt = $expires
                ? DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->value('expires_at')
                : null;
            if ($expires && ! is_string($expiresAt)) {
                throw new RuntimeException('The qualified Tender preview evidence expiry could not be pinned.');
            }
            $reference = ['recordType' => 'controlled.file-version', 'recordId' => $fileVersionId, 'businessVersion' => 1];
            $pins[] = [
                'fileVersionId' => $fileVersionId,
                'evidenceKind' => $kind,
                'mediaType' => 'application/pdf',
                'expiresAt' => $expiresAt,
                'evidenceRef' => $reference,
            ];
        }
        usort($pins, static fn (array $left, array $right): int => strcmp($left['evidenceKind'], $right['evidenceKind']));

        $attempt = DB::table('tender_prequalification_attempts')->where('id', self::QUALIFIED_ATTEMPT)->first();
        if ($attempt === null) {
            DB::table('tender_prequalification_attempts')->insert([
                'id' => self::QUALIFIED_ATTEMPT, 'tender_package_id' => self::TENDER, 'registration_id' => self::QUALIFIED_REGISTRATION,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'attempt_number' => 1, 'status' => 'submitted',
                'package_business_version' => 1, 'requirements_version_id' => 'e3000000-0000-4000-8000-000000000021',
                'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'evidence_pins' => json_encode($pins, JSON_THROW_ON_ERROR), 'submitted_at' => now()->subMinute(),
                'command_id' => 'local-preview-qualified-prequalification-001', 'command_fingerprint' => hash('sha256', 'local-preview-qualified-prequalification-001'),
                'created_at' => now()->subMinute(), 'updated_at' => now()->subMinute(),
            ]);
        } elseif ($attempt->tender_package_id !== self::TENDER || $attempt->registration_id !== self::QUALIFIED_REGISTRATION
            || $attempt->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY || $attempt->status !== 'submitted'
            || (int) $attempt->attempt_number !== 1 || (int) $attempt->package_business_version !== 1
            || (int) $attempt->registration_business_version !== 1
            || ! $this->sameJson($attempt->evidence_pins, $pins)) {
            throw new RuntimeException('The deterministic qualified Tender preview prequalification attempt conflicts with another record.');
        }
        foreach ($pins as $index => $pin) {
            $this->ensureQualificationEvidence(
                sprintf('e3000000-0000-4000-8000-%012d', 730 + $index),
                self::QUALIFIED_ATTEMPT,
                $pin['fileVersionId'],
                $pin['evidenceKind'],
                $pin['evidenceRef'],
            );
        }

        $decisionRefs = array_map(static fn (array $pin): array => [
            'fileVersionId' => $pin['fileVersionId'], 'evidenceKind' => $pin['evidenceKind'], 'reference' => $pin['evidenceRef'],
        ], $pins);
        $decision = DB::table('tender_prequalification_decisions')->where('attempt_id', self::QUALIFIED_ATTEMPT)->first();
        if ($decision === null) {
            DB::table('tender_prequalification_decisions')->insert([
                'id' => self::QUALIFIED_DECISION, 'attempt_id' => self::QUALIFIED_ATTEMPT,
                'criteria_id' => null, 'criteria_version' => null, 'requirements_version_id' => 'e3000000-0000-4000-8000-000000000021',
                'decision' => 'Pass', 'score' => null, 'evidence_refs' => json_encode($decisionRefs, JSON_THROW_ON_ERROR), 'reason' => null,
                'evaluator_customer_account_id' => self::OWNER_ACCOUNT, 'evaluated_at' => now()->subSeconds(45),
                'command_id' => 'local-preview-qualified-prequalification-pass-001', 'command_fingerprint' => hash('sha256', 'local-preview-qualified-prequalification-pass-001'),
                'created_at' => now()->subSeconds(45), 'updated_at' => now()->subSeconds(45),
            ]);
        } elseif ($decision->id !== self::QUALIFIED_DECISION || $decision->decision !== 'Pass'
            || $decision->requirements_version_id !== 'e3000000-0000-4000-8000-000000000021'
            || ! $this->sameJson($decision->evidence_refs, $decisionRefs) || $decision->evaluator_customer_account_id !== self::OWNER_ACCOUNT) {
            throw new RuntimeException('The deterministic qualified Tender preview Pass decision conflicts with another record.');
        }

        $addendumId = 'e3000000-0000-4000-8000-000000000503';
        $this->ensureAddendumRecipient('e3000000-0000-4000-8000-000000000740', $addendumId, self::QUALIFIED_CONTRACTOR_COMPANY, 1);
        $acknowledgement = DB::table('tender_addendum_acknowledgements')->where('addendum_id', $addendumId)->where('company_id', self::QUALIFIED_CONTRACTOR_COMPANY)->first();
        if ($acknowledgement === null) {
            DB::table('tender_addendum_acknowledgements')->insert([
                'id' => 'e3000000-0000-4000-8000-000000000741', 'addendum_id' => $addendumId,
                'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT, 'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY,
                'actor_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT, 'addendum_version' => 1, 'package_business_version' => 1,
                'command_id' => 'local-preview-qualified-addendum-ack-001', 'command_fingerprint' => hash('sha256', 'local-preview-qualified-addendum-ack-001'),
                'acknowledged_at' => now()->subSeconds(20), 'created_at' => now()->subSeconds(20), 'updated_at' => now()->subSeconds(20),
            ]);
        } elseif ($acknowledgement->id !== 'e3000000-0000-4000-8000-000000000741'
            || $acknowledgement->tender_package_id !== self::TENDER || $acknowledgement->project_id !== self::PROJECT
            || $acknowledgement->actor_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || (int) $acknowledgement->addendum_version !== 1 || (int) $acknowledgement->package_business_version !== 1
            || $acknowledgement->command_id !== 'local-preview-qualified-addendum-ack-001'
            || $acknowledgement->command_fingerprint !== hash('sha256', 'local-preview-qualified-addendum-ack-001')) {
            throw new RuntimeException('The deterministic qualified Tender preview addendum acknowledgement conflicts with another record.');
        }

        $draft = DB::table('tender_bid_drafts')->where('id', self::QUALIFIED_BID_DRAFT)->first();
        if ($draft === null) {
            DB::table('tender_bid_drafts')->insert([
                'id' => self::QUALIFIED_BID_DRAFT, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'registration_id' => self::QUALIFIED_REGISTRATION,
                'created_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT, 'package_business_version' => 1,
                'status' => 'submitted', 'submitted_at' => now()->subSecond(), 'created_at' => now()->subMinute(), 'updated_at' => now()->subSecond(),
            ]);
        } elseif ($draft->tender_package_id !== self::TENDER || $draft->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY
            || $draft->registration_id !== self::QUALIFIED_REGISTRATION || $draft->status !== 'submitted'
            || (int) $draft->package_business_version !== 1 || $draft->submitted_at === null) {
            throw new RuntimeException('The deterministic qualified Tender preview draft conflicts with another record.');
        }

        $this->ensureFileVersion(self::QUALIFIED_TECHNICAL_FILE, 'Qualified bidder technical submission.pdf', self::QUALIFIED_CONTRACTOR_COMPANY, self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_BID_DRAFT, 'tender.bid-draft', 'sealed-bid-technical', false);
        $this->ensureFileVersion(self::QUALIFIED_CV_FILE, 'Mariam Adel CV.pdf', self::QUALIFIED_CONTRACTOR_COMPANY, self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_BID_DRAFT, 'tender.bid-draft', 'tender-bid-team-cv', false);
        $this->ensureDraftEvidence('e3000000-0000-4000-8000-000000000742', self::QUALIFIED_BID_DRAFT, self::QUALIFIED_TECHNICAL_FILE, 'technical', 'local-preview-qualified-bid-technical-001');
        $this->ensureDraftTeamMember(self::QUALIFIED_TEAM_MEMBER, self::QUALIFIED_BID_DRAFT, 'Mariam Adel', 'Technical Lead', self::QUALIFIED_CV_FILE, 'local-preview-qualified-team-member-001');

        $bid = DB::table('tender_sealed_bids')->where('id', self::QUALIFIED_BID_DRAFT)->first();
        if ($bid === null) {
            DB::table('tender_sealed_bids')->insert([
                'id' => self::QUALIFIED_BID_DRAFT, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'registration_id' => self::QUALIFIED_REGISTRATION,
                'financial_envelope_id' => null, 'submitted_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'package_business_version' => 1, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now()->subSecond(),
                'command_id' => 'local-preview-qualified-technical-receipt-001', 'command_fingerprint' => hash('sha256', 'local-preview-qualified-technical-receipt-001'),
                'created_at' => now()->subSecond(), 'updated_at' => now()->subSecond(),
            ]);
        } elseif ($bid->tender_package_id !== self::TENDER || $bid->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY
            || $bid->registration_id !== self::QUALIFIED_REGISTRATION || $bid->financial_envelope_id !== null
            || $bid->submitted_by_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || $bid->server_received_at === null || $bid->command_id !== 'local-preview-qualified-technical-receipt-001'
            || $bid->command_fingerprint !== hash('sha256', 'local-preview-qualified-technical-receipt-001')
            || (int) $bid->package_business_version !== 1 || (int) $bid->business_version !== 1 || (int) $bid->record_version !== 1) {
            throw new RuntimeException('The deterministic qualified Tender preview technical receipt conflicts with another record.');
        }
        $this->ensureSealedBidEvidence('e3000000-0000-4000-8000-000000000743', self::QUALIFIED_BID_DRAFT, self::QUALIFIED_TECHNICAL_FILE, 'technical');
        $this->ensureSealedBidTeamMember(self::QUALIFIED_TEAM_MEMBER, self::QUALIFIED_BID_DRAFT, self::QUALIFIED_CONTRACTOR_COMPANY, 'Mariam Adel', 'Technical Lead', self::QUALIFIED_CV_FILE);
    }

    /**
     * Isolated local-only route for the Tender alternative-options workflow.
     * It deliberately does not alter the published technical-review package.
     */
    private function ensureAlternativeTenderPreview(): void
    {
        $this->ensureAlternativeTenderPackage();
        $this->ensureAlternativeTenderGrants();
        $this->ensureAlternativeDesignProjectDirectorAppointment();
        $this->ensureAlternativeTenderIssuedDocuments();
        $this->ensureAlternativeTenderEvaluationConfiguration();

        $registration = DB::table('tender_registrations')->where('id', self::ALTERNATIVE_REGISTRATION)->first();
        $registrationCommandId = 'local-preview-alternative-registration-001';
        if ($registration === null) {
            DB::table('tender_registrations')->insert([
                'id' => self::ALTERNATIVE_REGISTRATION, 'tender_package_id' => self::ALTERNATIVE_TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'representative_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'state' => 'registered', 'business_version' => 1, 'record_version' => 1,
                'command_id' => $registrationCommandId, 'command_fingerprint' => hash('sha256', $registrationCommandId),
                'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($registration->tender_package_id !== self::ALTERNATIVE_TENDER || $registration->project_id !== self::PROJECT
            || $registration->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY
            || $registration->representative_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || $registration->state !== 'registered' || (int) $registration->business_version !== 1
            || (int) $registration->record_version !== 1 || $registration->command_id !== $registrationCommandId
            || $registration->command_fingerprint !== hash('sha256', $registrationCommandId)) {
            throw new RuntimeException('The deterministic Tender alternative preview registration conflicts with another record.');
        }

        $qualificationReference = ['recordType' => 'controlled.file-version', 'recordId' => self::ALTERNATIVE_QUALIFICATION_FILE, 'businessVersion' => 1];
        $qualificationPins = [[
            'fileVersionId' => self::ALTERNATIVE_QUALIFICATION_FILE, 'evidenceKind' => 'companyRegistration',
            'mediaType' => 'application/pdf', 'expiresAt' => null, 'evidenceRef' => $qualificationReference,
        ]];
        $this->ensureFileVersion(
            self::ALTERNATIVE_QUALIFICATION_FILE,
            'Alternative preview company registration.pdf',
            self::QUALIFIED_CONTRACTOR_COMPANY,
            self::QUALIFIED_CONTRACTOR_ACCOUNT,
            self::ALTERNATIVE_REGISTRATION,
            'tender.prequalification-evidence',
            'companyRegistration',
            false,
            self::ALTERNATIVE_TENDER,
        );

        $attempt = DB::table('tender_prequalification_attempts')->where('id', self::ALTERNATIVE_QUALIFICATION_ATTEMPT)->first();
        $qualificationCommandId = 'local-preview-alternative-qualification-001';
        if ($attempt === null) {
            DB::table('tender_prequalification_attempts')->insert([
                'id' => self::ALTERNATIVE_QUALIFICATION_ATTEMPT, 'tender_package_id' => self::ALTERNATIVE_TENDER,
                'registration_id' => self::ALTERNATIVE_REGISTRATION, 'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY,
                'attempt_number' => 1, 'status' => 'submitted', 'package_business_version' => 1,
                'requirements_version_id' => self::ALTERNATIVE_PREQUALIFICATION_CONFIG, 'registration_business_version' => 1,
                'submitted_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'evidence_pins' => json_encode($qualificationPins, JSON_THROW_ON_ERROR), 'submitted_at' => now()->subMinute(),
                'command_id' => $qualificationCommandId, 'command_fingerprint' => hash('sha256', $qualificationCommandId),
                'created_at' => now()->subMinute(), 'updated_at' => now()->subMinute(),
            ]);
        } elseif ($attempt->tender_package_id !== self::ALTERNATIVE_TENDER || $attempt->registration_id !== self::ALTERNATIVE_REGISTRATION
            || $attempt->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY || (int) $attempt->attempt_number !== 1
            || $attempt->status !== 'submitted' || (int) $attempt->package_business_version !== 1
            || $attempt->requirements_version_id !== self::ALTERNATIVE_PREQUALIFICATION_CONFIG
            || (int) $attempt->registration_business_version !== 1
            || $attempt->submitted_by_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || ! $this->sameJson($attempt->evidence_pins, $qualificationPins)
            || $attempt->submitted_at === null || $attempt->command_id !== $qualificationCommandId
            || $attempt->command_fingerprint !== hash('sha256', $qualificationCommandId)) {
            throw new RuntimeException('The deterministic Tender alternative preview qualification attempt conflicts with another record.');
        }
        $this->ensureQualificationEvidence(
            self::ALTERNATIVE_QUALIFICATION_EVIDENCE,
            self::ALTERNATIVE_QUALIFICATION_ATTEMPT,
            self::ALTERNATIVE_QUALIFICATION_FILE,
            'companyRegistration',
            $qualificationReference,
        );

        $decisionRefs = [[
            'fileVersionId' => self::ALTERNATIVE_QUALIFICATION_FILE, 'evidenceKind' => 'companyRegistration', 'reference' => $qualificationReference,
        ]];
        $decision = DB::table('tender_prequalification_decisions')->where('attempt_id', self::ALTERNATIVE_QUALIFICATION_ATTEMPT)->first();
        $decisionCommandId = 'local-preview-alternative-qualification-pass-001';
        if ($decision === null) {
            DB::table('tender_prequalification_decisions')->insert([
                'id' => self::ALTERNATIVE_QUALIFICATION_DECISION, 'attempt_id' => self::ALTERNATIVE_QUALIFICATION_ATTEMPT,
                'criteria_id' => null, 'criteria_version' => null, 'requirements_version_id' => self::ALTERNATIVE_PREQUALIFICATION_CONFIG,
                'decision' => 'Pass', 'score' => null, 'evidence_refs' => json_encode($decisionRefs, JSON_THROW_ON_ERROR),
                'reason' => 'Synthetic qualification pass for the local Tender alternatives preview.',
                'evaluator_customer_account_id' => self::OWNER_ACCOUNT, 'evaluated_at' => now()->subSeconds(45),
                'command_id' => $decisionCommandId, 'command_fingerprint' => hash('sha256', $decisionCommandId),
                'created_at' => now()->subSeconds(45), 'updated_at' => now()->subSeconds(45),
            ]);
        } elseif ($decision->id !== self::ALTERNATIVE_QUALIFICATION_DECISION || $decision->attempt_id !== self::ALTERNATIVE_QUALIFICATION_ATTEMPT
            || $decision->criteria_id !== null || $decision->criteria_version !== null
            || $decision->requirements_version_id !== self::ALTERNATIVE_PREQUALIFICATION_CONFIG
            || $decision->decision !== 'Pass' || $decision->score !== null
            || ! $this->sameJson($decision->evidence_refs, $decisionRefs)
            || $decision->reason !== 'Synthetic qualification pass for the local Tender alternatives preview.'
            || $decision->evaluator_customer_account_id !== self::OWNER_ACCOUNT || $decision->evaluated_at === null
            || $decision->command_id !== $decisionCommandId || $decision->command_fingerprint !== hash('sha256', $decisionCommandId)) {
            throw new RuntimeException('The deterministic Tender alternative preview qualification decision conflicts with another record.');
        }

        $draft = DB::table('tender_bid_drafts')->where('id', self::ALTERNATIVE_BID_DRAFT)->first();
        if ($draft === null) {
            DB::table('tender_bid_drafts')->insert([
                'id' => self::ALTERNATIVE_BID_DRAFT, 'tender_package_id' => self::ALTERNATIVE_TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'registration_id' => self::ALTERNATIVE_REGISTRATION,
                'created_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT, 'package_business_version' => 1,
                'status' => 'submitted', 'submitted_at' => now()->subSecond(), 'created_at' => now()->subMinute(), 'updated_at' => now()->subSecond(),
            ]);
        } elseif ($draft->tender_package_id !== self::ALTERNATIVE_TENDER || $draft->project_id !== self::PROJECT
            || $draft->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY || $draft->registration_id !== self::ALTERNATIVE_REGISTRATION
            || (int) $draft->package_business_version !== 1 || $draft->status !== 'submitted' || $draft->submitted_at === null) {
            throw new RuntimeException('The deterministic Tender alternative preview bid draft conflicts with another record.');
        }
        $this->ensureFileVersion(
            self::ALTERNATIVE_TECHNICAL_FILE,
            'Alternative preview base technical submission.pdf',
            self::QUALIFIED_CONTRACTOR_COMPANY,
            self::QUALIFIED_CONTRACTOR_ACCOUNT,
            self::ALTERNATIVE_BID_DRAFT,
            'tender.bid-draft',
            'sealed-bid-technical',
            false,
            self::ALTERNATIVE_TENDER,
        );
        $this->ensureDraftEvidence(self::ALTERNATIVE_BID_EVIDENCE, self::ALTERNATIVE_BID_DRAFT, self::ALTERNATIVE_TECHNICAL_FILE, 'technical', 'local-preview-tender-alternative-preview-technical-001');

        $bid = DB::table('tender_sealed_bids')->where('id', self::ALTERNATIVE_BID_DRAFT)->first();
        if ($bid === null) {
            DB::table('tender_sealed_bids')->insert([
                'id' => self::ALTERNATIVE_BID_DRAFT, 'tender_package_id' => self::ALTERNATIVE_TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::QUALIFIED_CONTRACTOR_COMPANY, 'registration_id' => self::ALTERNATIVE_REGISTRATION,
                'financial_envelope_id' => null, 'submitted_by_customer_account_id' => self::QUALIFIED_CONTRACTOR_ACCOUNT,
                'package_business_version' => 1, 'business_version' => 1, 'record_version' => 1, 'server_received_at' => now()->subSecond(),
                'command_id' => 'local-preview-alternative-base-technical-receipt-001', 'command_fingerprint' => hash('sha256', 'local-preview-alternative-base-technical-receipt-001'),
                'created_at' => now()->subSecond(), 'updated_at' => now()->subSecond(),
            ]);
        } elseif ($bid->tender_package_id !== self::ALTERNATIVE_TENDER || $bid->project_id !== self::PROJECT
            || $bid->company_id !== self::QUALIFIED_CONTRACTOR_COMPANY || $bid->registration_id !== self::ALTERNATIVE_REGISTRATION
            || $bid->financial_envelope_id !== null || $bid->submitted_by_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT
            || (int) $bid->package_business_version !== 1 || (int) $bid->business_version !== 1
            || (int) $bid->record_version !== 1 || $bid->server_received_at === null
            || $bid->command_id !== 'local-preview-alternative-base-technical-receipt-001'
            || $bid->command_fingerprint !== hash('sha256', 'local-preview-alternative-base-technical-receipt-001')) {
            throw new RuntimeException('The deterministic Tender alternative preview technical receipt conflicts with another record.');
        }
        $this->ensureSealedBidEvidence('e3000000-0000-4000-8000-000000000816', self::ALTERNATIVE_BID_DRAFT, self::ALTERNATIVE_TECHNICAL_FILE, 'technical');
    }

    private function ensureAlternativeTenderPackage(): void
    {
        $package = DB::table('tender_packages')->where('id', self::ALTERNATIVE_TENDER)->first();
        if ($package === null) {
            DB::table('tender_packages')->insert([
                'id' => self::ALTERNATIVE_TENDER, 'project_id' => self::PROJECT, 'work_field_id' => self::WORK_FIELD,
                'owner_company_id' => self::OWNER_COMPANY, 'package_number' => 'LOCAL-ALTERNATIVES-001',
                'scope_kind' => 'full_project', 'section_refs' => '[]', 'state' => 'published', 'alternatives_allowed' => true,
                'business_version' => 1, 'record_version' => 1, 'published_by_customer_account_id' => self::OWNER_ACCOUNT,
                'publisher_role_reference' => 'owner-procurement-manager', 'command_id' => 'local-preview-alternative-tender-issue-001',
                'command_fingerprint' => hash('sha256', 'local-preview-alternative-tender-issue-001'),
                'issued_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($package->project_id !== self::PROJECT || $package->work_field_id !== self::WORK_FIELD
            || $package->owner_company_id !== self::OWNER_COMPANY || $package->package_number !== 'LOCAL-ALTERNATIVES-001'
            || $package->scope_kind !== 'full_project' || ! $this->sameJson($package->section_refs, [])
            || $package->state !== 'published' || ! (bool) $package->alternatives_allowed
            || (int) $package->business_version !== 1 || (int) $package->record_version !== 1
            || $package->published_by_customer_account_id !== self::OWNER_ACCOUNT
            || $package->publisher_role_reference !== 'owner-procurement-manager'
            || $package->command_id !== 'local-preview-alternative-tender-issue-001'
            || $package->command_fingerprint !== hash('sha256', 'local-preview-alternative-tender-issue-001')) {
            throw new RuntimeException('The deterministic Tender alternative preview package conflicts with another record.');
        }

        $config = DB::table('tender_prequalification_configurations')->where('tender_package_id', self::ALTERNATIVE_TENDER)->first();
        $requiredKinds = ['companyRegistration'];
        $formats = ['companyRegistration' => ['application/pdf']];
        $expiry = ['companyRegistration' => false];
        if ($config === null) {
            DB::table('tender_prequalification_configurations')->insert([
                'id' => self::ALTERNATIVE_PREQUALIFICATION_CONFIG, 'tender_package_id' => self::ALTERNATIVE_TENDER,
                'initial_deadline' => now()->addDays(7), 'resubmission_deadline' => now()->addDays(10),
                'resubmission_rule' => 'after_fail_until_deadline', 'clarification_deadline' => now()->addDays(8),
                'bid_deadline' => now()->addDays(21), 'opening_at' => now()->addDays(22), 'bid_bond_required' => false,
                'bid_bond_requirement_text' => null, 'required_evidence_kinds' => json_encode($requiredKinds, JSON_THROW_ON_ERROR),
                'required_evidence_formats' => json_encode($formats, JSON_THROW_ON_ERROR), 'required_evidence_expiry' => json_encode($expiry, JSON_THROW_ON_ERROR),
                'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'created_at' => now(),
            ]);
        } else {
            if ($config->id !== self::ALTERNATIVE_PREQUALIFICATION_CONFIG
                || $config->resubmission_rule !== 'after_fail_until_deadline'
                || ! in_array($config->bid_bond_required, [false, 0, '0'], true)
                || $config->bid_bond_requirement_text !== null
                || ! $this->sameJson($config->required_evidence_kinds, $requiredKinds)
                || ! $this->sameJson($config->required_evidence_formats, $formats)
                || ! $this->sameJson($config->required_evidence_expiry, $expiry)
                || $config->configured_by_customer_account_id !== self::OWNER_ACCOUNT
                || $config->initial_deadline === null || $config->resubmission_deadline === null
                || $config->clarification_deadline === null || $config->bid_deadline === null || $config->opening_at === null) {
                throw new RuntimeException('The deterministic Tender alternative preview prequalification configuration conflicts with another record.');
            }

            $initialDeadline = \Illuminate\Support\Carbon::parse($config->initial_deadline);
            $clarificationDeadline = \Illuminate\Support\Carbon::parse($config->clarification_deadline);
            $resubmissionDeadline = \Illuminate\Support\Carbon::parse($config->resubmission_deadline);
            $bidDeadline = \Illuminate\Support\Carbon::parse($config->bid_deadline);
            $openingAt = \Illuminate\Support\Carbon::parse($config->opening_at);
            if (! $initialDeadline->isFuture() || ! $clarificationDeadline->isFuture()
                || ! $resubmissionDeadline->isFuture() || ! $bidDeadline->isFuture() || ! $openingAt->isFuture()
                || ! $initialDeadline->lt($clarificationDeadline) || ! $clarificationDeadline->lt($resubmissionDeadline)
                || ! $resubmissionDeadline->lt($bidDeadline) || ! $bidDeadline->lt($openingAt)) {
                throw new RuntimeException('The deterministic Tender alternative preview prequalification deadlines are stale or out of order.');
            }
        }
    }

    private function ensureAlternativeTenderGrants(): void
    {
        $this->ensureAlternativeTenderGrant(self::ALTERNATIVE_CONTRACTOR_GRANT, self::QUALIFIED_CONTRACTOR_ACCOUNT, self::QUALIFIED_CONTRACTOR_COMPANY, 'contractor-estimator', ['tender.documents.read', 'tender.status.read', 'tender.bid.submit']);
        $this->ensureAlternativeTenderGrant(self::ALTERNATIVE_DIRECTOR_GRANT, self::DESIGN_PROJECT_DIRECTOR_ACCOUNT, self::DESIGN_PROJECT_DIRECTOR_COMPANY, 'design-project-director', ['tender.evaluation.score']);
        $this->ensureAlternativeTenderGrant(self::ALTERNATIVE_COMMITTEE_GRANT, self::COMMITTEE_ACCOUNT, self::OWNER_COMPANY, 'owner-tender-committee-member', ['tender.evaluation.score']);
    }

    private function ensureAlternativeTenderGrant(string $id, string $accountId, string $companyId, string $role, array $permissions): void
    {
        $scope = ['phases' => ['Tender'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        $existing = DB::table('scoped_access_grants')->where('id', $id)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== $accountId || $existing->company_id !== $companyId || $existing->role_id !== $role
                || ! $this->sameJson($existing->permission_ids, $permissions) || $existing->scope_kind !== 'tender'
                || $existing->scope_company_id !== null || $existing->scope_project_id !== self::PROJECT
                || $existing->scope_tender_id !== self::ALTERNATIVE_TENDER || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT || $existing->status !== 'active'
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->revoked_at !== null || $existing->effective_from === null || $existing->effective_until === null
                || \Illuminate\Support\Carbon::parse($existing->effective_from)->isFuture()
                || ! \Illuminate\Support\Carbon::parse($existing->effective_until)->isFuture()
                || (Schema::hasColumn('scoped_access_grants', 'context') && ! $this->sameJson($existing->context, []))
                || (Schema::hasColumn('scoped_access_grants', 'restrictions') && ! $this->sameJson($existing->restrictions, $scope))) {
                throw new RuntimeException('A deterministic Tender alternative preview access grant conflicts with another record.');
            }

            return;
        }
        $now = now();
        $row = [
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR), 'scope_kind' => 'tender', 'scope_company_id' => null,
            'scope_project_id' => self::PROJECT, 'scope_tender_id' => self::ALTERNATIVE_TENDER, 'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(), 'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null, 'created_at' => $now, 'updated_at' => $now,
        ];
        if (Schema::hasColumn('scoped_access_grants', 'context')) {
            $row['context'] = json_encode([], JSON_THROW_ON_ERROR);
        }
        if (Schema::hasColumn('scoped_access_grants', 'restrictions')) {
            $row['restrictions'] = json_encode($scope, JSON_THROW_ON_ERROR);
        }
        DB::table('scoped_access_grants')->insert($row);
    }

    private function ensureAlternativeDesignProjectDirectorAppointment(): void
    {
        $appointment = DB::table('design_appointments')->where('id', self::DESIGN_PROJECT_DIRECTOR_APPOINTMENT)->first();
        if ($appointment === null || $appointment->project_id !== self::PROJECT
            || $appointment->consultant_company_id !== self::DESIGN_PROJECT_DIRECTOR_COMPANY
            || $appointment->source_agreement_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW'
            || $appointment->source_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-TENDER-ROLE-APPOINTMENT'
            || $this->json($appointment->authorised_role_ids) !== ['design-project-director']
            || $appointment->status !== 'active' || (int) $appointment->record_version !== 1
            || $appointment->effective_from === null || $appointment->effective_until === null
            || \Illuminate\Support\Carbon::parse($appointment->effective_from)->isFuture()
            || ! \Illuminate\Support\Carbon::parse($appointment->effective_until)->isFuture()) {
            throw new RuntimeException('The current Design Project Director appointment is missing, stale, or conflicts with the Tender alternatives preview.');
        }
    }

    private function ensureAlternativeTenderIssuedDocuments(): void
    {
        foreach ([
            ['e3000000-0000-4000-8000-000000000820', 'e3000000-0000-4000-8000-000000000300', 'boq', 'e3000000-0000-4000-8000-000000000310'],
            ['e3000000-0000-4000-8000-000000000821', 'e3000000-0000-4000-8000-000000000301', 'conditions', 'e3000000-0000-4000-8000-000000000311'],
            ['e3000000-0000-4000-8000-000000000822', 'e3000000-0000-4000-8000-000000000302', 'specifications', 'e3000000-0000-4000-8000-000000000312'],
        ] as [$id, $fileVersionId, $kind, $recordId]) {
            $this->ensureAlternativeTenderPackageFileVersion($id, $fileVersionId, $kind, ['recordType' => 'project-document', 'recordId' => $recordId, 'businessVersion' => 1]);
        }
        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $drawingId = sprintf('e3000000-0000-4000-8000-%012d', 400 + $index);
            $revisionId = sprintf('e3000000-0000-4000-8000-%012d', 410 + $index);
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 420 + $index);
            $this->ensureAlternativeTenderDesignFreeze(
                sprintf('e3000000-0000-4000-8000-%012d', 823 + $index),
                $discipline,
                sprintf('e3000000-0000-4000-8000-%012d', 440 + $index),
                [['drawingId' => $drawingId, 'revisionId' => $revisionId, 'businessVersion' => 1, 'fileVersionId' => $fileVersionId]],
            );
            $this->ensureAlternativeTenderPackageFileVersion(
                sprintf('e3000000-0000-4000-8000-%012d', 828 + $index),
                $fileVersionId,
                'drawings',
                ['recordType' => 'design-drawing-revision', 'recordId' => $revisionId, 'businessVersion' => 1],
            );
        }
    }

    private function ensureAlternativeTenderEvaluationConfiguration(): void
    {
        $configuration = DB::table('tender_evaluation_configurations')->where('id', self::ALTERNATIVE_EVALUATION_CONFIG)->first();
        if ($configuration === null) {
            DB::table('tender_evaluation_configurations')->insert([
                'id' => self::ALTERNATIVE_EVALUATION_CONFIG, 'tender_package_id' => self::ALTERNATIVE_TENDER,
                'business_version' => 1, 'package_business_version' => 1, 'amendment_allowed' => false,
                'alternative_minimum_assessments' => 1, 'alternative_decision_authority_account_id' => self::COMMITTEE_ACCOUNT,
                'criteria_addendum_id' => null, 'command_id' => 'local-preview-alternative-evaluation-config-001',
                'command_fingerprint' => hash('sha256', 'local-preview-alternative-evaluation-config-001'),
                'configured_by_customer_account_id' => self::OWNER_ACCOUNT, 'configured_by_role_reference' => 'owner-procurement-manager', 'created_at' => now(),
            ]);
        } elseif ($configuration->tender_package_id !== self::ALTERNATIVE_TENDER || (int) $configuration->business_version !== 1
            || (int) $configuration->package_business_version !== 1 || (bool) $configuration->amendment_allowed
            || (int) $configuration->alternative_minimum_assessments !== 1
            || $configuration->alternative_decision_authority_account_id !== self::COMMITTEE_ACCOUNT
            || $configuration->criteria_addendum_id !== null || $configuration->configured_by_customer_account_id !== self::OWNER_ACCOUNT
            || $configuration->configured_by_role_reference !== 'owner-procurement-manager'
            || $configuration->command_id !== 'local-preview-alternative-evaluation-config-001'
            || $configuration->command_fingerprint !== hash('sha256', 'local-preview-alternative-evaluation-config-001')) {
            throw new RuntimeException('The deterministic Tender alternative preview evaluation configuration conflicts with another record.');
        }

        $criterion = DB::table('tender_evaluation_criteria')->where('configuration_id', self::ALTERNATIVE_EVALUATION_CONFIG)->where('criterion_key', 'technical-compliance')->first();
        if ($criterion === null) {
            DB::table('tender_evaluation_criteria')->insert([
                'id' => 'e3000000-0000-4000-8000-000000000834', 'configuration_id' => self::ALTERNATIVE_EVALUATION_CONFIG,
                'criterion_key' => 'technical-compliance', 'category' => 'technical', 'label' => 'Technical compliance',
                'weight' => 100.0, 'minimum_score' => 0, 'maximum_score' => 5, 'evidence_required' => true, 'created_at' => now(),
            ]);
        } elseif ($criterion->id !== 'e3000000-0000-4000-8000-000000000834' || $criterion->category !== 'technical'
            || $criterion->label !== 'Technical compliance' || (float) $criterion->weight !== 100.0
            || (float) $criterion->minimum_score !== 0.0 || (float) $criterion->maximum_score !== 5.0 || ! (bool) $criterion->evidence_required) {
            throw new RuntimeException('The deterministic Tender alternative preview evaluation criterion conflicts with another record.');
        }
        if (DB::table('tender_evaluation_criteria')->where('configuration_id', self::ALTERNATIVE_EVALUATION_CONFIG)->count() !== 1) {
            throw new RuntimeException('The deterministic Tender alternative preview evaluation configuration contains unexpected criteria.');
        }

        $this->ensureAlternativeTenderCommitteeMember(self::ALTERNATIVE_COMMITTEE_MEMBER, self::COMMITTEE_ACCOUNT, 'owner-tender-committee-member');
        $this->ensureAlternativeTenderCommitteeMember(self::ALTERNATIVE_DIRECTOR_MEMBER, self::DESIGN_PROJECT_DIRECTOR_ACCOUNT, 'design-project-director');
        if (DB::table('tender_evaluation_committee_members')->where('configuration_id', self::ALTERNATIVE_EVALUATION_CONFIG)->count() !== 2) {
            throw new RuntimeException('The deterministic Tender alternative preview committee roster contains unexpected members.');
        }
    }

    private function ensureAlternativeTenderCommitteeMember(string $id, string $accountId, string $role): void
    {
        $byId = DB::table('tender_evaluation_committee_members')->where('id', $id)->first();
        $member = DB::table('tender_evaluation_committee_members')->where('configuration_id', self::ALTERNATIVE_EVALUATION_CONFIG)->where('customer_account_id', $accountId)->first();
        if ($member === null) {
            if ($byId !== null) {
                throw new RuntimeException('The deterministic Tender alternative preview committee roster conflicts with another record.');
            }
            DB::table('tender_evaluation_committee_members')->insert([
                'id' => $id, 'configuration_id' => self::ALTERNATIVE_EVALUATION_CONFIG,
                'customer_account_id' => $accountId, 'role_reference' => $role, 'created_at' => now(),
            ]);

            return;
        }
        if ($member->id !== $id || $member->role_reference !== $role) {
            throw new RuntimeException('The deterministic Tender alternative preview committee roster conflicts with another record.');
        }
    }

    /** @param array<string,mixed> $sourceRef */
    private function ensureAlternativeTenderPackageFileVersion(string $id, string $fileVersionId, string $kind, array $sourceRef): void
    {
        if (! DB::table('controlled_file_versions')->where('file_version_id', $fileVersionId)->exists()) {
            throw new RuntimeException('The deterministic Tender alternative preview requires its referenced issued FileVersion.');
        }
        $byId = DB::table('tender_package_file_versions')->where('id', $id)->first();
        $row = DB::table('tender_package_file_versions')->where('tender_package_id', self::ALTERNATIVE_TENDER)->where('file_version_id', $fileVersionId)->first();
        if ($row === null) {
            if ($byId !== null || ($kind !== 'drawings' && DB::table('tender_package_file_versions')->where('tender_package_id', self::ALTERNATIVE_TENDER)->where('kind', $kind)->where('file_version_id', '!=', $fileVersionId)->exists())) {
                throw new RuntimeException('The deterministic Tender alternative preview issued document conflicts with another record.');
            }
            DB::table('tender_package_file_versions')->insert([
                'id' => $id, 'tender_package_id' => self::ALTERNATIVE_TENDER, 'file_version_id' => $fileVersionId,
                'kind' => $kind, 'source_ref' => json_encode($sourceRef, JSON_THROW_ON_ERROR), 'created_at' => now(),
            ]);

            return;
        }
        if ($row->id !== $id || $row->tender_package_id !== self::ALTERNATIVE_TENDER || $row->file_version_id !== $fileVersionId
            || $row->kind !== $kind || ! $this->sameJson($row->source_ref, $sourceRef)) {
            throw new RuntimeException('The deterministic Tender alternative preview issued document conflicts with another record.');
        }
    }

    /** @param list<array{drawingId:string,revisionId:string,businessVersion:int,fileVersionId:string}> $revisions */
    private function ensureAlternativeTenderDesignFreeze(string $id, string $discipline, string $designPackageId, array $revisions): void
    {
        $byId = DB::table('tender_package_design_freezes')->where('id', $id)->first();
        $row = DB::table('tender_package_design_freezes')->where('tender_package_id', self::ALTERNATIVE_TENDER)->where('discipline', $discipline)->first();
        if ($row === null) {
            if ($byId !== null) {
                throw new RuntimeException('The deterministic Tender alternative preview design freeze conflicts with another record.');
            }
            DB::table('tender_package_design_freezes')->insert([
                'id' => $id, 'tender_package_id' => self::ALTERNATIVE_TENDER, 'discipline' => $discipline,
                'design_package_id' => $designPackageId, 'design_business_version' => 1,
                'included_revisions' => json_encode($revisions, JSON_THROW_ON_ERROR), 'created_at' => now(),
            ]);

            return;
        }
        if ($row->id !== $id || $row->tender_package_id !== self::ALTERNATIVE_TENDER || $row->discipline !== $discipline
            || $row->design_package_id !== $designPackageId || (int) $row->design_business_version !== 1
            || ! $this->sameJson($row->included_revisions, $revisions)) {
            throw new RuntimeException('The deterministic Tender alternative preview design freeze conflicts with another record.');
        }
    }

    private function ensureQualificationStandard(): void
    {
        $standard = DB::table('tender_qualification_criteria_standards')->where('id', self::QUALIFICATION_STANDARD)->where('version', 1)->first();
        if ($standard === null) {
            DB::table('tender_qualification_criteria_standards')->insert([
                'id' => self::QUALIFICATION_STANDARD, 'version' => 1,
                'standard_document' => json_encode(['criteria' => [['key' => 'financial-and-technical-capacity', 'label' => 'Financial and technical capacity', 'weight' => 100, 'passScore' => 70]]], JSON_THROW_ON_ERROR),
                'active' => true, 'created_at' => now(),
            ]);
        }
        $assignment = DB::table('tender_project_field_criteria')->where('project_id', self::PROJECT)->where('work_field_id', self::WORK_FIELD)->first();
        if ($assignment === null) {
            DB::table('tender_project_field_criteria')->insert([
                'project_id' => self::PROJECT, 'work_field_id' => self::WORK_FIELD,
                'criteria_id' => self::QUALIFICATION_STANDARD, 'criteria_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($assignment->criteria_id !== self::QUALIFICATION_STANDARD || (int) $assignment->criteria_version !== 1) {
            throw new RuntimeException('The Tender preview project already has a different qualification criteria version assigned.');
        }
    }

    private function ensureSyntheticDocumentsAndBid(): void
    {
        $kinds = ['companyRegistration', 'projectHistory', 'employeeCount', 'equipment', 'financialStatements', 'solvencyLetter'];
        $evidencePins = [];
        foreach ($kinds as $index => $kind) {
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 100 + $index);
            $this->ensureFileVersion($fileVersionId, 'Tender qualification '.$kind.'.pdf', self::CONTRACTOR_COMPANY, self::CONTRACTOR_ACCOUNT, self::REGISTRATION, 'tender.prequalification-evidence', $kind, true);
            $reference = ['recordType' => 'controlled.file-version', 'recordId' => $fileVersionId, 'businessVersion' => 1];
            $evidencePins[] = ['fileVersionId' => $fileVersionId, 'evidenceKind' => $kind, 'evidenceRef' => $reference];
        }

        $attempt = DB::table('tender_prequalification_attempts')->where('id', self::QUALIFICATION_ATTEMPT)->first();
        if ($attempt === null) {
            DB::table('tender_prequalification_attempts')->insert([
                'id' => self::QUALIFICATION_ATTEMPT, 'tender_package_id' => self::TENDER, 'registration_id' => self::REGISTRATION,
                'company_id' => self::CONTRACTOR_COMPANY, 'attempt_number' => 1, 'status' => 'submitted',
                'package_business_version' => 1, 'requirements_version_id' => 'e3000000-0000-4000-8000-000000000021',
                'registration_business_version' => 1, 'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT,
                'evidence_pins' => json_encode($evidencePins, JSON_THROW_ON_ERROR), 'submitted_at' => now()->subMinute(),
                'command_id' => 'local-preview-prequalification-001', 'command_fingerprint' => hash('sha256', 'local-preview-prequalification-001'),
                'created_at' => now()->subMinute(), 'updated_at' => now()->subMinute(),
            ]);
        }
        foreach ($kinds as $index => $kind) {
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 100 + $index);
            $this->ensureQualificationEvidence(
                sprintf('e3000000-0000-4000-8000-%012d', 200 + $index),
                self::QUALIFICATION_ATTEMPT,
                $fileVersionId,
                $kind,
                ['recordType' => 'controlled.file-version', 'recordId' => $fileVersionId, 'businessVersion' => 1],
            );
        }

        $packageKinds = ['boq', 'conditions', 'specifications'];
        foreach ($packageKinds as $index => $kind) {
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 300 + $index);
            $recordId = sprintf('e3000000-0000-4000-8000-%012d', 310 + $index);
            $this->ensureFileVersion($fileVersionId, 'Issued '.$kind.'.pdf', self::OWNER_COMPANY, self::OWNER_ACCOUNT, $recordId, 'project-document', null, false);
            $this->ensureProjectDocumentVersion($recordId, $kind, 'Issued '.$kind, 1, $fileVersionId);
            if (! DB::table('tender_package_file_versions')->where('tender_package_id', self::TENDER)->where('kind', $kind)->exists()) {
                DB::table('tender_package_file_versions')->insert([
                    'id' => sprintf('e3000000-0000-4000-8000-%012d', 320 + $index), 'tender_package_id' => self::TENDER,
                    'file_version_id' => $fileVersionId, 'kind' => $kind,
                    'source_ref' => json_encode(['recordType' => 'project-document', 'recordId' => $recordId, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                ]);
            }
        }

        $changedSpecificationsId = 'e3000000-0000-4000-8000-000000000500';
        $this->ensureFileVersion($changedSpecificationsId, 'Addendum 1 updated specifications.pdf', self::OWNER_COMPANY, self::OWNER_ACCOUNT, 'e3000000-0000-4000-8000-000000000312', 'project-document', null, false);
        $this->ensureProjectDocumentVersion('e3000000-0000-4000-8000-000000000312', 'specifications', 'Issued specifications', 2, $changedSpecificationsId);
        $clarificationId = 'e3000000-0000-4000-8000-000000000501';
        $responseId = 'e3000000-0000-4000-8000-000000000502';
        $addendumId = 'e3000000-0000-4000-8000-000000000503';
        $clarification = DB::table('tender_clarifications')->where('id', $clarificationId)->first();
        if ($clarification === null) {
            DB::table('tender_clarifications')->insert([
                'id' => $clarificationId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'requester_company_id' => self::CONTRACTOR_COMPANY, 'requester_customer_account_id' => self::CONTRACTOR_ACCOUNT,
                'source_file_version_id' => 'e3000000-0000-4000-8000-000000000301',
                'question_text' => 'Synthetic clarification: confirm the updated specification reference.', 'status' => 'scope_change_pending',
                'business_version' => 1, 'record_version' => 1, 'command_id' => 'local-preview-clarification-001',
                'command_fingerprint' => hash('sha256', 'local-preview-clarification-001'), 'asked_at' => now()->subMinutes(2),
                'created_at' => now()->subMinutes(2), 'updated_at' => now()->subMinutes(2),
            ]);
        } elseif ($clarification->tender_package_id !== self::TENDER || $clarification->project_id !== self::PROJECT
            || $clarification->requester_company_id !== self::CONTRACTOR_COMPANY
            || $clarification->requester_customer_account_id !== self::CONTRACTOR_ACCOUNT
            || $clarification->source_file_version_id !== 'e3000000-0000-4000-8000-000000000301'
            || $clarification->question_text !== 'Synthetic clarification: confirm the updated specification reference.'
            || $clarification->status !== 'scope_change_pending' || (int) $clarification->business_version !== 1
            || (int) $clarification->record_version !== 1 || $clarification->command_id !== 'local-preview-clarification-001'
            || $clarification->command_fingerprint !== hash('sha256', 'local-preview-clarification-001')) {
            throw new RuntimeException('The deterministic Tender preview clarification conflicts with another record.');
        }
        $response = DB::table('tender_clarification_responses')->where('id', $responseId)->first();
        if ($response === null) {
            DB::table('tender_clarification_responses')->insert([
                'id' => $responseId, 'clarification_id' => $clarificationId, 'response_version' => 1,
                'author_customer_account_id' => self::OWNER_ACCOUNT, 'author_role_reference' => 'owner-procurement-manager',
                'disposition' => 'scope_change_pending', 'answer_text' => 'A synthetic revised specification is issued as Addendum 1.',
                'reason' => 'The updated file changes shared tender scope.', 'command_id' => 'local-preview-clarification-response-001',
                'command_fingerprint' => hash('sha256', 'local-preview-clarification-response-001'), 'answered_at' => now()->subMinute(),
                'created_at' => now()->subMinute(), 'updated_at' => now()->subMinute(),
            ]);
        } elseif ($response->clarification_id !== $clarificationId || (int) $response->response_version !== 1
            || $response->author_customer_account_id !== self::OWNER_ACCOUNT
            || $response->author_role_reference !== 'owner-procurement-manager' || $response->disposition !== 'scope_change_pending'
            || $response->answer_text !== 'A synthetic revised specification is issued as Addendum 1.'
            || $response->reason !== 'The updated file changes shared tender scope.'
            || $response->command_id !== 'local-preview-clarification-response-001'
            || $response->command_fingerprint !== hash('sha256', 'local-preview-clarification-response-001')) {
            throw new RuntimeException('The deterministic Tender preview clarification response conflicts with another record.');
        }
        $addendum = DB::table('tender_addenda')->where('id', $addendumId)->first();
        if ($addendum === null) {
            DB::table('tender_addenda')->insert([
                'id' => $addendumId, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'number' => 1, 'business_version' => 1, 'source_clarification_id' => $clarificationId,
                'source_response_id' => $responseId, 'source_response_version' => 1,
                'issued_by_customer_account_id' => self::OWNER_ACCOUNT, 'owner_company_id' => self::OWNER_COMPANY,
                'command_id' => 'local-preview-addendum-001', 'command_fingerprint' => hash('sha256', 'local-preview-addendum-001'),
                'issued_at' => now()->subSeconds(30), 'created_at' => now()->subSeconds(30), 'updated_at' => now()->subSeconds(30),
            ]);
        } elseif ($addendum->tender_package_id !== self::TENDER || $addendum->project_id !== self::PROJECT
            || (int) $addendum->number !== 1 || (int) $addendum->business_version !== 1
            || $addendum->source_clarification_id !== $clarificationId || $addendum->source_response_id !== $responseId
            || (int) $addendum->source_response_version !== 1 || $addendum->issued_by_customer_account_id !== self::OWNER_ACCOUNT
            || $addendum->owner_company_id !== self::OWNER_COMPANY || $addendum->command_id !== 'local-preview-addendum-001'
            || $addendum->command_fingerprint !== hash('sha256', 'local-preview-addendum-001')) {
            throw new RuntimeException('The deterministic Tender preview addendum conflicts with another record.');
        }
        $this->ensureAddendumFileVersion(
            'e3000000-0000-4000-8000-000000000504',
            $addendumId,
            $changedSpecificationsId,
            ['recordType' => 'project-document', 'recordId' => 'e3000000-0000-4000-8000-000000000312', 'businessVersion' => 2],
        );
        $this->ensureAddendumRecipient('e3000000-0000-4000-8000-000000000505', $addendumId, self::CONTRACTOR_COMPANY, 1);

        foreach (['architectural', 'structural', 'mep', 'low-current', 'civil'] as $index => $discipline) {
            $drawingId = sprintf('e3000000-0000-4000-8000-%012d', 400 + $index);
            $revisionId = sprintf('e3000000-0000-4000-8000-%012d', 410 + $index);
            $fileVersionId = sprintf('e3000000-0000-4000-8000-%012d', 420 + $index);
            $this->ensureFileVersion($fileVersionId, 'Issued '.$discipline.' drawing.pdf', self::OWNER_COMPANY, self::OWNER_ACCOUNT, $revisionId, 'design-drawing-revision', null, false);
            if (! DB::table('design_drawings')->where('id', $drawingId)->exists()) {
                DB::table('design_drawings')->insert([
                    'id' => $drawingId, 'project_id' => self::PROJECT, 'discipline' => $discipline,
                    'drawing_number' => 'LP-'.strtoupper($discipline).'-001', 'drawing_number_normalized' => 'LP-'.strtoupper($discipline).'-001',
                    'title' => 'Synthetic '.$discipline.' drawing', 'drawing_type' => 'plan', 'scale' => '1:100', 'status' => 'approved',
                    'command_id' => $drawingId, 'command_fingerprint' => hash('sha256', $drawingId),
                    'registered_by_customer_account_id' => self::OWNER_ACCOUNT, 'record_version' => 1, 'business_revision' => 1,
                    'registered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            if (! DB::table('design_drawing_revisions')->where('id', $revisionId)->exists()) {
                DB::table('design_drawing_revisions')->insert([
                    'id' => $revisionId, 'project_id' => self::PROJECT, 'drawing_id' => $drawingId, 'discipline' => $discipline,
                    'revision_code' => 'A', 'revision_code_normalized' => 'A', 'file_version_id' => $fileVersionId,
                    'evidence_ref' => json_encode(['fileVersionId' => $fileVersionId], JSON_THROW_ON_ERROR),
                    'recorded_by_customer_account_id' => self::OWNER_ACCOUNT, 'uploader_company_id' => self::OWNER_COMPANY,
                    'status' => 'approved', 'record_version' => 1, 'business_revision' => 1, 'command_id' => $revisionId,
                    'command_fingerprint' => hash('sha256', $revisionId), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
                ]);
            }
            if (! DB::table('tender_package_design_freezes')->where('tender_package_id', self::TENDER)->where('discipline', $discipline)->exists()) {
                DB::table('tender_package_design_freezes')->insert([
                    'id' => sprintf('e3000000-0000-4000-8000-%012d', 430 + $index), 'tender_package_id' => self::TENDER,
                    'discipline' => $discipline, 'design_package_id' => sprintf('e3000000-0000-4000-8000-%012d', 440 + $index),
                    'design_business_version' => 1, 'included_revisions' => json_encode([['drawingId' => $drawingId, 'revisionId' => $revisionId, 'businessVersion' => 1, 'fileVersionId' => $fileVersionId]], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                ]);
            }
            if (! DB::table('tender_package_file_versions')->where('tender_package_id', self::TENDER)->where('file_version_id', $fileVersionId)->exists()) {
                DB::table('tender_package_file_versions')->insert([
                    'id' => sprintf('e3000000-0000-4000-8000-%012d', 450 + $index), 'tender_package_id' => self::TENDER,
                    'file_version_id' => $fileVersionId, 'kind' => 'drawings',
                    'source_ref' => json_encode(['recordType' => 'design-drawing-revision', 'recordId' => $revisionId, 'businessVersion' => 1], JSON_THROW_ON_ERROR),
                    'created_at' => now(),
                ]);
            }
        }

        if (! DB::table('tender_bid_drafts')->where('id', self::BID_DRAFT)->exists()) {
            DB::table('tender_bid_drafts')->insert([
                'id' => self::BID_DRAFT, 'tender_package_id' => self::TENDER, 'project_id' => self::PROJECT,
                'company_id' => self::CONTRACTOR_COMPANY, 'registration_id' => self::REGISTRATION,
                'created_by_customer_account_id' => self::CONTRACTOR_ACCOUNT, 'package_business_version' => 1,
                'status' => 'open', 'submitted_at' => null, 'created_at' => now()->subSeconds(30), 'updated_at' => now()->subSeconds(30),
            ]);
        }
        foreach ([
            ['file' => 'e3000000-0000-4000-8000-000000000460', 'name' => 'Technical submission.pdf', 'envelope' => 'technical', 'kind' => 'sealed-bid-technical', 'command' => 'local-preview-bid-technical-001'],
            ['file' => 'e3000000-0000-4000-8000-000000000462', 'name' => 'Omar Nabil CV.pdf', 'envelope' => 'team_cv', 'kind' => 'tender-bid-team-cv', 'command' => 'local-preview-bid-team-cv-001'],
        ] as $index => $evidence) {
            $this->ensureFileVersion($evidence['file'], $evidence['name'], self::CONTRACTOR_COMPANY, self::CONTRACTOR_ACCOUNT, self::BID_DRAFT, 'tender.bid-draft', $evidence['kind'], false);
            $this->ensureDraftEvidence(
                sprintf('e3000000-0000-4000-8000-%012d', 470 + $index),
                self::BID_DRAFT,
                $evidence['file'],
                $evidence['envelope'],
                $evidence['command'],
            );
        }
        $this->ensureDraftTeamMember(
            'e3000000-0000-4000-8000-000000000472',
            self::BID_DRAFT,
            'Omar Nabil',
            'Site Manager',
            'e3000000-0000-4000-8000-000000000462',
            'local-preview-team-member-001',
        );
    }

    /** @param array<string,mixed> $evidenceRef */
    private function ensureQualificationEvidence(string $id, string $attemptId, string $fileVersionId, string $kind, array $evidenceRef): void
    {
        $byId = DB::table('tender_prequalification_attempt_evidence')->where('id', $id)->first();
        $row = DB::table('tender_prequalification_attempt_evidence')->where('attempt_id', $attemptId)->where('evidence_kind', $kind)->first();
        if ($row === null) {
            if ($byId !== null || DB::table('tender_prequalification_attempt_evidence')->where('attempt_id', $attemptId)->where('file_version_id', $fileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview qualification evidence child conflicts with another record.');
            }
            DB::table('tender_prequalification_attempt_evidence')->insert([
                'id' => $id, 'attempt_id' => $attemptId, 'file_version_id' => $fileVersionId, 'evidence_kind' => $kind,
                'evidence_ref' => json_encode($evidenceRef, JSON_THROW_ON_ERROR), 'created_at' => now(),
            ]);

            return;
        }
        if ($row->id !== $id || $row->attempt_id !== $attemptId || $row->file_version_id !== $fileVersionId
            || $row->evidence_kind !== $kind || ! $this->sameJson($row->evidence_ref, $evidenceRef)) {
            throw new RuntimeException('A deterministic Tender preview qualification evidence child conflicts with another record.');
        }
    }

    /** @param array<string,mixed> $sourceRef */
    private function ensureAddendumFileVersion(string $id, string $addendumId, string $fileVersionId, array $sourceRef): void
    {
        $byId = DB::table('tender_addendum_file_versions')->where('id', $id)->first();
        $row = DB::table('tender_addendum_file_versions')->where('addendum_id', $addendumId)->where('document_kind', 'specifications')->first();
        if ($row === null) {
            if ($byId !== null || DB::table('tender_addendum_file_versions')->where('addendum_id', $addendumId)->where('file_version_id', $fileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview addendum file child conflicts with another record.');
            }
            DB::table('tender_addendum_file_versions')->insert([
                'id' => $id, 'addendum_id' => $addendumId, 'file_version_id' => $fileVersionId,
                'document_kind' => 'specifications', 'source_ref' => json_encode($sourceRef, JSON_THROW_ON_ERROR),
                'created_at' => now()->subSeconds(30),
            ]);

            return;
        }
        if ($row->id !== $id || $row->addendum_id !== $addendumId || $row->file_version_id !== $fileVersionId
            || $row->document_kind !== 'specifications' || ! $this->sameJson($row->source_ref, $sourceRef)) {
            throw new RuntimeException('A deterministic Tender preview addendum file child conflicts with another record.');
        }
    }

    private function ensureAddendumRecipient(string $id, string $addendumId, string $companyId, int $packageBusinessVersion): void
    {
        $byId = DB::table('tender_addendum_recipients')->where('id', $id)->first();
        $row = DB::table('tender_addendum_recipients')->where('addendum_id', $addendumId)->where('company_id', $companyId)->first();
        if ($row === null) {
            if ($byId !== null) {
                throw new RuntimeException('A deterministic Tender preview addendum recipient child conflicts with another record.');
            }
            DB::table('tender_addendum_recipients')->insert([
                'id' => $id, 'addendum_id' => $addendumId, 'tender_package_id' => self::TENDER,
                'project_id' => self::PROJECT, 'package_business_version' => $packageBusinessVersion,
                'company_id' => $companyId, 'created_at' => now()->subSeconds(30),
            ]);

            return;
        }
        if ($row->id === $id && $row->addendum_id === $addendumId
            && $row->tender_package_id === self::TENDER && $row->project_id === self::PROJECT
            && $row->company_id === $companyId && $row->package_business_version === null) {
            // These legacy local-only recipient rows predate the package-version pin.
            // Preserve the immutable history; new rows always record the exact version.
            return;
        }
        if ($row->id !== $id || $row->addendum_id !== $addendumId || $row->tender_package_id !== self::TENDER
            || $row->project_id !== self::PROJECT || $row->company_id !== $companyId
            || (int) $row->package_business_version !== $packageBusinessVersion) {
            throw new RuntimeException('A deterministic Tender preview addendum recipient child conflicts with another record.');
        }
    }

    private function ensureDraftEvidence(string $id, string $draftId, string $fileVersionId, string $envelope, string $commandId): void
    {
        $byId = DB::table('tender_bid_draft_evidence')->where('id', $id)->first();
        $row = DB::table('tender_bid_draft_evidence')->where('draft_id', $draftId)->where('envelope', $envelope)->first();
        $reference = ['fileVersionId' => $fileVersionId];
        if ($row === null) {
            if ($byId !== null || DB::table('tender_bid_draft_evidence')->where('draft_id', $draftId)->where('file_version_id', $fileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview draft evidence child conflicts with another record.');
            }
            DB::table('tender_bid_draft_evidence')->insert([
                'id' => $id, 'draft_id' => $draftId, 'file_version_id' => $fileVersionId, 'envelope' => $envelope,
                'command_id' => $commandId, 'evidence_ref' => json_encode($reference, JSON_THROW_ON_ERROR), 'created_at' => now()->subSecond(),
            ]);

            return;
        }
        if ($row->id !== $id || $row->draft_id !== $draftId || $row->file_version_id !== $fileVersionId
            || $row->envelope !== $envelope || $row->command_id !== $commandId || ! $this->sameJson($row->evidence_ref, $reference)) {
            throw new RuntimeException('A deterministic Tender preview draft evidence child conflicts with another record.');
        }
    }

    private function ensureDraftTeamMember(string $id, string $draftId, string $name, string $role, string $cvFileVersionId, string $commandId): void
    {
        $row = DB::table('tender_bid_draft_team_members')->where('id', $id)->first();
        if ($row === null) {
            if (DB::table('tender_bid_draft_team_members')->where('draft_id', $draftId)->where('cv_file_version_id', $cvFileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview draft team child conflicts with another record.');
            }
            DB::table('tender_bid_draft_team_members')->insert([
                'id' => $id, 'draft_id' => $draftId, 'name' => $name, 'role' => $role,
                'cv_file_version_id' => $cvFileVersionId, 'cv_version' => 1, 'command_id' => $commandId, 'created_at' => now()->subSecond(),
            ]);

            return;
        }
        if ($row->draft_id !== $draftId || $row->name !== $name || $row->role !== $role
            || $row->cv_file_version_id !== $cvFileVersionId || (int) $row->cv_version !== 1 || $row->command_id !== $commandId) {
            throw new RuntimeException('A deterministic Tender preview draft team child conflicts with another record.');
        }
    }

    private function ensureSealedBidEvidence(string $id, string $sealedBidId, string $fileVersionId, string $envelope): void
    {
        $byId = DB::table('tender_sealed_bid_evidence')->where('id', $id)->first();
        $row = DB::table('tender_sealed_bid_evidence')->where('sealed_bid_id', $sealedBidId)->where('envelope', $envelope)->first();
        $reference = ['fileVersionId' => $fileVersionId];
        if ($row === null) {
            if ($byId !== null || DB::table('tender_sealed_bid_evidence')->where('sealed_bid_id', $sealedBidId)->where('file_version_id', $fileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview sealed evidence child conflicts with another record.');
            }
            DB::table('tender_sealed_bid_evidence')->insert([
                'id' => $id, 'sealed_bid_id' => $sealedBidId, 'file_version_id' => $fileVersionId,
                'envelope' => $envelope, 'evidence_ref' => json_encode($reference, JSON_THROW_ON_ERROR), 'created_at' => now()->subSecond(),
            ]);

            return;
        }
        if ($row->id !== $id || $row->sealed_bid_id !== $sealedBidId || $row->file_version_id !== $fileVersionId
            || $row->envelope !== $envelope || ! $this->sameJson($row->evidence_ref, $reference)) {
            throw new RuntimeException('A deterministic Tender preview sealed evidence child conflicts with another record.');
        }
    }

    private function ensureSealedBidTeamMember(string $id, string $sealedBidId, string $companyId, string $name, string $role, string $cvFileVersionId): void
    {
        $row = DB::table('tender_bid_team_members')->where('id', $id)->first();
        if ($row === null) {
            if (DB::table('tender_bid_team_members')->where('sealed_bid_id', $sealedBidId)->where('cv_file_version_id', $cvFileVersionId)->exists()) {
                throw new RuntimeException('A deterministic Tender preview sealed team child conflicts with another record.');
            }
            DB::table('tender_bid_team_members')->insert([
                'id' => $id, 'sealed_bid_id' => $sealedBidId, 'tender_package_id' => self::TENDER,
                'project_id' => self::PROJECT, 'company_id' => $companyId, 'bid_version' => 1,
                'name' => $name, 'role' => $role, 'cv_file_version_id' => $cvFileVersionId,
                'cv_version' => 1, 'created_at' => now()->subSecond(),
            ]);

            return;
        }
        if ($row->sealed_bid_id !== $sealedBidId || $row->tender_package_id !== self::TENDER
            || $row->project_id !== self::PROJECT || $row->company_id !== $companyId || (int) $row->bid_version !== 1
            || $row->name !== $name || $row->role !== $role || $row->cv_file_version_id !== $cvFileVersionId
            || (int) $row->cv_version !== 1) {
            throw new RuntimeException('A deterministic Tender preview sealed team child conflicts with another record.');
        }
    }

    private function ensureFileVersion(string $id, string $filename, string $companyId, string $actorId, string $recordId, string $owningRecordType, ?string $evidenceKind, bool $expires, string $tenderId = self::TENDER): void
    {
        $file = DB::table('controlled_file_versions')->where('file_version_id', $id)->first();
        $objectVersionId = 'local-tender-preview-'.$id;
        $path = 'controlled-evidence/originals/'.$objectVersionId;
        $bytes = $this->syntheticPdf($filename);
        $checksum = hash('sha256', $bytes);
        $disk = Storage::disk('local');
        if ($file === null) {
            if (! $disk->exists($path)) {
                $disk->put($path, $bytes);
            }
            $this->ensurePrivateBytes($disk, $path, $bytes, $checksum);
            DB::table('controlled_file_versions')->insert([
                'id' => 'file:'.$id, 'file_version_id' => $id, 'file_id' => 'e3000000-0000-4000-8000-'.substr(hash('sha256', $id), 0, 12),
                'filename' => $filename, 'media_type' => 'application/pdf', 'uploader_actor_id' => $actorId,
                'uploader_company_id' => $companyId, 'server_recorded_at' => now(), 'object_version_id' => $objectVersionId,
                'checksum_sha256' => $checksum, 'project_id' => self::PROJECT,
                'scope_company_id' => $companyId === self::OWNER_COMPANY ? null : $companyId, 'scope_contract_id' => null,
                'scope_tender_id' => $companyId === self::OWNER_COMPANY ? null : $tenderId,
                'owning_record_type' => $owningRecordType,
                'owning_record_id' => $recordId, 'owning_business_version' => 1, 'lifecycle' => 'original',
                'replaces_file_version_id' => null, 'source_design_evidence_ref' => null, 'correction' => null,
                'evidence_kind' => $evidenceKind, 'expires_at' => $expires ? now()->addYear()->toDateString() : null, 'created_at' => now(),
            ]);
        } else {
            if ($file->filename !== $filename || $file->project_id !== self::PROJECT || $file->checksum_sha256 !== $checksum
                || $file->object_version_id !== $objectVersionId || $file->media_type !== 'application/pdf' || $file->lifecycle !== 'original'
                || $file->uploader_company_id !== $companyId || $file->uploader_actor_id !== $actorId
                || $file->scope_company_id !== ($companyId === self::OWNER_COMPANY ? null : $companyId)
                || $file->scope_tender_id !== ($companyId === self::OWNER_COMPANY ? null : $tenderId)
                || $file->scope_contract_id !== null || (int) $file->owning_business_version !== 1
                || $file->owning_record_type !== $owningRecordType || $file->owning_record_id !== $recordId
                || $file->replaces_file_version_id !== null || $file->evidence_kind !== $evidenceKind) {
                throw new RuntimeException('A deterministic Tender preview FileVersion ID conflicts with different metadata.');
            }
            $this->ensurePrivateBytes($disk, $path, $bytes, $checksum);
        }
    }

    private function ensureProjectDocumentVersion(string $id, string $kind, string $title, int $version, string $fileVersionId): void
    {
        $document = DB::table('project_documents')->where('id', $id)->first();
        if ($document === null) {
            DB::table('project_documents')->insert([
                'id' => $id, 'project_id' => self::PROJECT, 'owner_company_id' => self::OWNER_COMPANY,
                'document_kind' => $kind, 'title' => $title, 'current_version' => $version,
                'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($document->project_id !== self::PROJECT || $document->document_kind !== $kind || (int) $document->current_version < $version) {
            if ($document->project_id !== self::PROJECT || $document->document_kind !== $kind || (int) $document->current_version !== $version - 1) {
                throw new RuntimeException('A deterministic Tender preview project document conflicts with another version.');
            }
            DB::table('project_documents')->where('id', $id)->update(['current_version' => $version, 'updated_at' => now()]);
        }
        if (! DB::table('project_document_versions')->where('file_version_id', $fileVersionId)->exists()) {
            DB::table('project_document_versions')->insert([
                'id' => sprintf('e3000000-0000-4000-8000-%012d', 600 + (int) substr($fileVersionId, -3)),
                'project_document_id' => $id, 'business_version' => $version, 'file_version_id' => $fileVersionId,
                'uploaded_by_customer_account_id' => self::OWNER_ACCOUNT, 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
            ]);
        }
    }

    private function ensurePrivateBytes(FilesystemAdapter $disk, string $path, string $bytes, string $checksum): void
    {
        if (! $disk->exists($path) && ! $disk->put($path, $bytes)) {
            throw new RuntimeException('A synthetic Tender preview file could not be stored locally.');
        }
        if (! $disk->setVisibility($path, 'private') || $disk->getVisibility($path) !== 'private'
            || ! hash_equals($checksum, hash('sha256', (string) $disk->get($path)))) {
            throw new RuntimeException('A synthetic Tender preview file failed its private storage or checksum check.');
        }
    }

    private function syntheticPdf(string $title): string
    {
        $safeTitle = preg_replace('/[^A-Za-z0-9 ._-]/', '', $title) ?: 'Synthetic preview';
        $stream = 'BT /F1 15 Tf 36 740 Td ('.str_replace(['\\', '(', ')'], ['\\\\', '\\(', '\\)'], $safeTitle).') Tj ET';
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length '.strlen($stream)." >>\nstream\n".$stream."\nendstream",
        ];
        $pdf = "%PDF-1.4\n";
        $offsets = [0];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= "xref\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach (array_slice($offsets, 1) as $offset) {
            $pdf .= sprintf('%010d 00000 n ', $offset)."\n";
        }
        $pdf .= "trailer\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";

        return $pdf;
    }

    private function json(?string $value): mixed
    {
        return $value === null ? null : $this->canonicalizeJson(json_decode($value, true, 512, JSON_THROW_ON_ERROR));
    }

    private function sameJson(?string $actual, mixed $expected): bool
    {
        return $this->json($actual) === $this->canonicalizeJson($expected);
    }

    private function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        foreach ($value as $key => $item) {
            $value[$key] = $this->canonicalizeJson($item);
        }
        if (! array_is_list($value)) {
            ksort($value, SORT_STRING);
        }

        return $value;
    }
}
