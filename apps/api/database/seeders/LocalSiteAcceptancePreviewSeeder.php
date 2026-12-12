<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\Contracts\Seeders\LocalSiteTeamPreviewContractSeeder;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

/** Synthetic, local-only Site workflow data for authenticated browser review. */
final class LocalSiteAcceptancePreviewSeeder extends Seeder
{
    private const CONSULTANT_COMPANY_ID = 'c3000000-0000-4000-8000-000000000001';

    private const CONSULTANT_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000002';

    private const CONTRACTOR_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000003';

    private const OWNER_ACCOUNT_ID = LocalSiteTeamPreviewContractSeeder::OWNER_ACCOUNT_ID;

    private const QS_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000004';

    private const RESIDENT_ENGINEER_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000005';

    private const OWNER_FINANCE_ACCOUNT_ID = 'c3000000-0000-4000-8000-000000000006';

    private const WORK_ITEM_ID = 'c3000000-0000-4000-8000-000000000010';

    private const DRAWING_ID = 'c3000000-0000-4000-8000-000000000013';

    private const APPOINTMENT_ID = 'c3000000-0000-4000-8000-000000000014';

    private const DESIGN_DRAWING_ID = 'c3000000-0000-4000-8000-000000000051';

    private const DESIGN_REVISION_ID = 'c3000000-0000-4000-8000-000000000052';

    private const DESIGN_FILE_VERSION_ID = 'c3000000-0000-4000-8000-000000000053';

    private const SHOP_DRAWING_FILE_VERSION_ID = 'c3000000-0000-4000-8000-000000000054';

    private const TERMS_FILE_VERSION_ID = 'c2000000-0000-4000-8000-000000000004';

    private const CONSULTANT_GRANT_ID = 'c3000000-0000-4000-8000-000000000031';

    private const CONTRACTOR_GRANT_ID = 'c3000000-0000-4000-8000-000000000032';

    private const CONTRACTOR_PROGRAMME_GRANT_ID = 'c3000000-0000-4000-8000-000000000060';

    private const CONSULTANT_PROGRAMME_GRANT_ID = 'c3000000-0000-4000-8000-000000000061';

    private const QS_PAYMENT_GRANT_ID = 'c3000000-0000-4000-8000-000000000062';

    private const RESIDENT_ENGINEER_PAYMENT_GRANT_ID = 'c3000000-0000-4000-8000-000000000063';

    private const OWNER_FINANCE_PAYMENT_GRANT_ID = 'c3000000-0000-4000-8000-000000000064';

    private const CONTRACTOR_PAYMENT_RECEIPT_GRANT_ID = 'c3000000-0000-4000-8000-000000000068';

    private const OWNER_FINANCE_INSTALLMENT_GRANT_ID = 'c3000000-0000-4000-8000-000000000069';

    private const CONSULTANT_NCR_CLOSE_GRANT_ID = 'c3000000-0000-4000-8000-000000000065';

    private const CONTRACTOR_NCR_RESPOND_GRANT_ID = 'c3000000-0000-4000-8000-000000000066';

    private const RESIDENT_ENGINEER_NCR_RAISE_GRANT_ID = 'c3000000-0000-4000-8000-000000000067';

    public function run(bool $accountsOnly = false): void
    {
        if (! app()->environment('local') || DB::connection()->getDriverName() !== 'mysql'
            || DB::connection()->getDatabaseName() !== 'blueprint_authority_platform_local'
            || ! in_array(DB::connection()->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)) {
            throw new RuntimeException('Site acceptance preview seeding requires APP_ENV=local and the blueprint_authority_platform_local MySQL database.');
        }

        $password = Env::get('SITE_PREVIEW_PASSWORD');
        if (! is_string($password) || strlen($password) < 16) {
            throw new RuntimeException('Set SITE_PREVIEW_PASSWORD to a private password of at least 16 characters before seeding.');
        }

        DB::transaction(function () use ($password, $accountsOnly): void {
            $contract = DB::table('contracts')->where('id', LocalSiteTeamPreviewContractSeeder::CONTRACT_ID)->first();
            $project = DB::table('projects')->where('id', LocalSiteTeamPreviewContractSeeder::PROJECT_ID)->first();
            $contractor = DB::table('companies')->where('id', LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID)->first();
            $owner = DB::table('customer_accounts')->where('id', self::OWNER_ACCOUNT_ID)->first();

            if ($project === null || $project->owner_company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
                || $contract === null || $contract->project_id !== $project->id
                || $contract->owner_company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
                || $contract->awarded_company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
                || $contract->state !== 'Active' || $contract->terms_file_version_id !== self::TERMS_FILE_VERSION_ID
                || $contractor === null || $owner === null
                || $owner->company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID) {
                throw new RuntimeException('The expected synthetic preview project, owner, contractor, and active Contract must exist unchanged.');
            }

            $this->ensurePreviewContractRemainsLocked($contract);
            $this->assertPaymentPreviewQueuesRemainEmpty();

            $this->ensureCompany();
            $this->ensureAccounts($password);
            $this->ensureOwnerPreviewPassword($password);
            $this->ensureGrant(self::CONSULTANT_GRANT_ID, self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-site-engineer', [
                'contract.read', 'site.ir.claim', 'site.drawing.review', 'site.ir.grade-a', 'site.ir.grade-b', 'site.ir.grade-c', 'site.ir.grade-d',
            ]);
            $this->ensureGrant(self::CONTRACTOR_GRANT_ID, self::CONTRACTOR_ACCOUNT_ID, LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID, 'contractor-site-manager', [
                'contract.read', 'site.ir.submit', 'site.ir.dispute', 'site.daily-report.read',
            ]);
            $this->ensureGrant(self::QS_PAYMENT_GRANT_ID, self::QS_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-quantity-surveyor', [
                'contract.read', 'payments.ipc.qs-certify',
            ]);
            $this->ensureGrant(self::RESIDENT_ENGINEER_PAYMENT_GRANT_ID, self::RESIDENT_ENGINEER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer', [
                'contract.read', 'payments.ipc.re-certify',
            ]);
            $this->ensureGrant(
                self::OWNER_FINANCE_PAYMENT_GRANT_ID,
                self::OWNER_FINANCE_ACCOUNT_ID,
                LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID,
                'owner-finance',
                ['contract.read', 'ipc.owner-approve'],
                ['Payment'],
                ['re-certified'],
            );
            $this->ensureGrant(
                self::OWNER_FINANCE_INSTALLMENT_GRANT_ID,
                self::OWNER_FINANCE_ACCOUNT_ID,
                LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID,
                'owner-finance',
                ['contract.read', 'payment.installment.verify'],
                ['Payment'],
                ['OwnerApproved', 'PartiallyPaid', 'Paid'],
            );
            $this->ensureGrant(
                self::CONTRACTOR_PAYMENT_RECEIPT_GRANT_ID,
                self::CONTRACTOR_ACCOUNT_ID,
                LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
                'contractor-director',
                ['contract.read', 'payment.receipt.confirm'],
                ['Payment'],
                ['PartiallyPaid', 'Paid'],
            );
            $this->ensureGrant(self::CONSULTANT_NCR_CLOSE_GRANT_ID, self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-site-engineer', ['site.ncr.close']);
            $this->ensureGrant(self::CONTRACTOR_NCR_RESPOND_GRANT_ID, self::CONTRACTOR_ACCOUNT_ID, LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID, 'contractor-site-manager', ['site.ncr.respond']);
            $this->ensureGrant(self::RESIDENT_ENGINEER_NCR_RAISE_GRANT_ID, self::RESIDENT_ENGINEER_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer', ['site.ncr.raise']);
            $this->ensureProgrammeGrant(self::CONTRACTOR_PROGRAMME_GRANT_ID, self::CONTRACTOR_ACCOUNT_ID, LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID, 'contractor-site-manager', ['contract.programme.read', 'contract.programme.submit', 'contract.progress.submit']);
            $this->ensureProgrammeGrant(self::CONSULTANT_PROGRAMME_GRANT_ID, self::CONSULTANT_ACCOUNT_ID, self::CONSULTANT_COMPANY_ID, 'execution-resident-engineer', ['contract.programme.read', 'contract.programme.review']);

            if ($accountsOnly) {
                return;
            }

            $this->ensureAppointment();
            $this->ensureWorkItem();
            $this->ensureDesignPrerequisite();
            $this->ensureDrawing();
        });
    }

    private function ensureCompany(): void
    {
        $company = DB::table('companies')->where('id', self::CONSULTANT_COMPANY_ID)->first();
        if ($company !== null) {
            $types = $this->decodeJson($company->company_types);
            if ($company->label !== 'Synthetic Local Preview Consultant' || $types !== ['Consultant']
                || $company->status !== 'active' || (int) $company->record_version !== 1) {
                throw new RuntimeException('The deterministic synthetic Site preview Consultant company ID conflicts with another company.');
            }

            return;
        }
        DB::table('companies')->insert([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Local Preview Consultant',
            'company_types' => json_encode(['Consultant'], JSON_THROW_ON_ERROR),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureAccounts(string $password): void
    {
        $this->ensureLogin('preview.consultant@example.test', 'Synthetic Site Reviewer', self::CONSULTANT_COMPANY_ID, self::CONSULTANT_ACCOUNT_ID, $password);
        $this->ensureLogin('preview.contractor@example.test', 'Synthetic Site Manager', LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID, self::CONTRACTOR_ACCOUNT_ID, $password);
        $this->ensureLogin('preview.qs@example.test', 'Synthetic Quantity Surveyor', self::CONSULTANT_COMPANY_ID, self::QS_ACCOUNT_ID, $password);
        $this->ensureLogin('preview.resident-engineer@example.test', 'Synthetic Resident Engineer', self::CONSULTANT_COMPANY_ID, self::RESIDENT_ENGINEER_ACCOUNT_ID, $password);
        $this->ensureLogin('preview.owner-finance@example.test', 'Synthetic Owner Finance', LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID, self::OWNER_FINANCE_ACCOUNT_ID, $password);
    }

    private function ensureLogin(string $email, string $name, string $companyId, string $accountId, string $password): void
    {
        $account = DB::table('customer_accounts')->where('id', $accountId)->first();
        if ($account === null) {
            $this->insertIfAbsent('customer_accounts', $accountId, [
                'id' => $accountId, 'company_id' => $companyId, 'label' => $name.' (Synthetic Local Preview)',
                'status' => 'active', 'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
            ]);
        } elseif ($account->company_id !== $companyId || $account->label !== $name.' (Synthetic Local Preview)'
            || $account->status !== 'active' || (int) $account->record_version !== 1) {
            throw new RuntimeException('A deterministic Site preview account ID conflicts with an existing account.');
        }

        $user = User::query()->where('email', $email)->first();
        $created = $user === null;
        if ($user === null) {
            $user = User::query()->create(['name' => $name.' (Synthetic Local Preview)', 'email' => $email, 'password' => Hash::make($password)]);
        } elseif ($user->name !== $name.' (Synthetic Local Preview)') {
            throw new RuntimeException('A synthetic Site preview login email is already used by another user.');
        }

        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', $accountId)->first();
        if ($identity !== null) {
            if ((int) $identity->user_id !== (int) $user->id) {
                throw new RuntimeException('A deterministic Site preview account is linked to a different login identity.');
            }

            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if (! $created) {
            throw new RuntimeException('A synthetic Site preview login email already exists without its deterministic preview account link.');
        }
        if (DB::table('customer_account_login_identities')->where('user_id', $user->id)->exists()) {
            throw new RuntimeException('A synthetic Site preview login is already linked to another customer account.');
        }
        DB::table('customer_account_login_identities')->insert(['customer_account_id' => $accountId, 'user_id' => $user->id, 'created_at' => now(), 'updated_at' => now()]);
    }

    private function ensureOwnerPreviewPassword(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')
            ->where('customer_account_id', self::OWNER_ACCOUNT_ID)
            ->first();
        if ($identity === null) {
            return;
        }

        $user = User::query()->find($identity->user_id);
        if ($user === null || ! str_ends_with(strtolower($user->email), '.test')
            || ! str_contains(strtolower($user->name), 'preview')) {
            throw new RuntimeException('The Owner preview identity is not a verified synthetic local login.');
        }

        $user->forceFill(['password' => Hash::make($password)])->save();
    }

    /** @param list<string> $permissions */
    private function ensureGrant(
        string $id,
        string $accountId,
        string $companyId,
        string $role,
        array $permissions,
        array $phases = ['Execution'],
        array $recordStates = ['ALL_RECORD_STATES'],
    ): void {
        // A site engineer's role names their disciplines; "all disciplines" brings no inspection requests (12 Dec 2026).
        $disciplines = $role === 'execution-site-engineer'
            ? ['Architectural', 'Structural', 'Mechanical', 'Electrical', 'Plumbing']
            : ['ALL_DISCIPLINES'];
        $restrictions = ['phases' => $phases, 'disciplines' => $disciplines, 'recordStates' => $recordStates];
        $existing = DB::table('scoped_access_grants')->where('id', $id)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== $accountId || $existing->company_id !== $companyId
                || $existing->role_id !== $role || $existing->scope_kind !== 'contract'
                || $existing->scope_project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
                || $existing->scope_contract_id !== LocalSiteTeamPreviewContractSeeder::CONTRACT_ID
                || $this->decodeJson($existing->permission_ids) !== $permissions
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== $restrictions
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || $existing->issuance_kind !== 'ordinary'
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('A deterministic Site preview access grant ID conflicts with another record.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR), 'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode($restrictions, JSON_THROW_ON_ERROR),
            'scope_kind' => 'contract', 'scope_company_id' => null, 'scope_project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID,
            'scope_tender_id' => null, 'scope_contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID,
            'effective_from' => $now->copy()->subMinute(), 'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID, 'grant_version' => 1, 'record_version' => 1,
            'status' => 'active', 'revoked_at' => null, 'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    /** @param list<string> $permissions */
    private function ensureProgrammeGrant(string $id, string $accountId, string $companyId, string $role, array $permissions): void
    {
        $existing = DB::table('scoped_access_grants')->where('id', $id)->first();
        $restrictions = ['phases' => ['Contracts'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']];
        if ($existing !== null) {
            if ($existing->customer_account_id !== $accountId || $existing->company_id !== $companyId || $existing->role_id !== $role
                || $existing->scope_kind !== 'contract' || $existing->scope_project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
                || $existing->scope_contract_id !== LocalSiteTeamPreviewContractSeeder::CONTRACT_ID
                || $this->decodeJson($existing->permission_ids) !== $permissions || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== $restrictions || $existing->scope_company_id !== null || $existing->scope_tender_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('A deterministic synthetic programme preview grant ID conflicts with another record.');
            }

            return;
        }
        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => $id, 'customer_account_id' => $accountId, 'company_id' => $companyId, 'role_id' => $role,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR), 'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode($restrictions, JSON_THROW_ON_ERROR), 'scope_kind' => 'contract', 'scope_company_id' => null,
            'scope_project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID, 'scope_tender_id' => null,
            'scope_contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID, 'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2), 'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1, 'record_version' => 1, 'status' => 'active', 'revoked_at' => null,
            'created_at' => $now, 'updated_at' => $now,
        ]);
    }

    private function ensureAppointment(): void
    {
        $this->insertIfAbsent('execution_appointments', self::APPOINTMENT_ID, [
            'id' => self::APPOINTMENT_ID, 'project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID,
            'contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID, 'company_id' => self::CONSULTANT_COMPANY_ID,
            'effective_from' => now()->subMinute(), 'effective_until' => now()->addYears(2), 'status' => 'active',
            'record_version' => 1, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ensurePreviewContractRemainsLocked(object $contract): void
    {
        $expectedAward = [
            'recordType' => 'synthetic.local-preview-award',
            'recordId' => 'c2000000-0000-4000-8000-000000000003',
            'businessVersion' => 1,
            'synthetic' => true,
        ];
        $expectedHandover = ['recordType' => 'site-handover', 'recordId' => 'c3000000-0000-4000-8000-000000000011', 'businessVersion' => 1];
        $award = $this->decodeJson($contract->accepted_loa_ref);
        $handover = $this->decodeJson($contract->required_handover_ref);

        if ($this->canonicalizeJson($award) !== $this->canonicalizeJson($expectedAward)
            || ! in_array($contract->site_activation, ['Locked', 'Available'], true)
            || ($handover !== null && $this->canonicalizeJson($handover) !== $this->canonicalizeJson($expectedHandover))) {
            throw new RuntimeException('The deterministic local Site preview Contract no longer matches its synthetic award and activation markers.');
        }

        if ($contract->site_activation !== 'Locked' || $handover !== null) {
            DB::table('contracts')->where('id', LocalSiteTeamPreviewContractSeeder::CONTRACT_ID)->update([
                'site_activation' => 'Locked',
                'required_handover_ref' => null,
                'updated_at' => now(),
            ]);
        }
    }

    private function assertPaymentPreviewQueuesRemainEmpty(): void
    {
        if (DB::table('payment_ipc_claims')
            ->where('contract_id', LocalSiteTeamPreviewContractSeeder::CONTRACT_ID)
            ->exists()) {
            throw new RuntimeException('The local Payment preview requires empty IPC queues until a current activated Site source chain is available.');
        }
    }

    private function ensureWorkItem(): void
    {
        $contractId = LocalSiteTeamPreviewContractSeeder::CONTRACT_ID;
        $this->insertIfAbsent('contract_work_items', self::WORK_ITEM_ID, [
            'id' => self::WORK_ITEM_ID, 'project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID, 'contract_id' => $contractId,
            'contract_business_version' => 1, 'source_file_version_id' => self::TERMS_FILE_VERSION_ID,
            'source_locator' => 'SYNTHETIC LOCAL PREVIEW / BOQ / STR-01', 'item_code' => 'SYN-PREVIEW-STR-01',
            'description' => 'SYNTHETIC LOCAL PREVIEW: reinforced concrete sample work item.', 'discipline' => 'Structural',
            'unit' => 'm3', 'contracted_quantity' => 100, 'location' => 'Synthetic Grid A1', 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function ensureDrawing(): void
    {
        $contractId = LocalSiteTeamPreviewContractSeeder::CONTRACT_ID;
        $this->resetSyntheticDrawingToSubmitted();
        $this->insertIfAbsent('site_contractor_drawings', self::DRAWING_ID, [
            'id' => self::DRAWING_ID, 'project_id' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID, 'contract_id' => $contractId,
            'contract_business_version' => 1, 'contractor_company_id' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
            'design_drawing_id' => self::DESIGN_DRAWING_ID, 'design_revision_id' => self::DESIGN_REVISION_ID,
            'design_revision_business_version' => 1, 'design_file_version_id' => self::DESIGN_FILE_VERSION_ID,
            'file_version_id' => self::SHOP_DRAWING_FILE_VERSION_ID,
            'evidence_ref' => json_encode($this->shopDrawingEvidenceRef(), JSON_THROW_ON_ERROR),
            'discipline' => 'Structural', 'drawing_number' => 'SYN-PREVIEW-01',
            'title' => 'SYNTHETIC LOCAL PREVIEW: sample structural drawing', 'status' => 'submitted',
            'submitted_by_customer_account_id' => self::CONTRACTOR_ACCOUNT_ID, 'reviewed_by_customer_account_id' => null,
            'review_reason' => null,
            'submitted_at' => now(), 'reviewed_at' => null, 'business_version' => 1, 'record_version' => 1,
            'created_at' => now(), 'updated_at' => now(),
        ]);
    }

    private function resetSyntheticDrawingToSubmitted(): void
    {
        $drawing = DB::table('site_contractor_drawings')->where('id', self::DRAWING_ID)->first();
        if ($drawing === null || $drawing->status === 'submitted') {
            return;
        }

        if ($drawing->project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
            || $drawing->contract_id !== LocalSiteTeamPreviewContractSeeder::CONTRACT_ID
            || $drawing->contractor_company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID
            || $drawing->design_drawing_id !== self::DESIGN_DRAWING_ID
            || $drawing->design_revision_id !== self::DESIGN_REVISION_ID
            || $drawing->file_version_id !== self::SHOP_DRAWING_FILE_VERSION_ID
            || $drawing->title !== 'SYNTHETIC LOCAL PREVIEW: sample structural drawing'
            || $drawing->status !== 'approved-for-field'
            || $drawing->submitted_by_customer_account_id !== self::CONTRACTOR_ACCOUNT_ID
            || $drawing->reviewed_by_customer_account_id !== self::CONSULTANT_ACCOUNT_ID
            || $drawing->review_reason !== 'SYNTHETIC LOCAL PREVIEW: fixture only; no design approval is represented.'
            || (int) $drawing->business_version !== 1 || (int) $drawing->record_version !== 1) {
            throw new RuntimeException('The deterministic Site preview drawing has changed; refusing to rewrite a non-preview review.');
        }

        DB::table('site_contractor_drawings')->where('id', self::DRAWING_ID)->update([
            'status' => 'submitted',
            'reviewed_by_customer_account_id' => null,
            'review_reason' => null,
            'reviewed_at' => null,
            'updated_at' => now(),
        ]);
    }

    private function ensureDesignPrerequisite(): void
    {
        $projectId = LocalSiteTeamPreviewContractSeeder::PROJECT_ID;
        $approvalRemoved = $this->removeSyntheticDesignApproval();
        $this->resetSyntheticDesignRevisionToDraft($approvalRemoved);
        $designEvidence = [
            'fileVersionId' => self::DESIGN_FILE_VERSION_ID,
            'fileId' => 'c3000000-0000-4000-8000-000000000055',
            'objectVersionId' => 'synthetic-local-preview-design-v1',
            'checksumSha256' => hash('sha256', 'synthetic local preview design source'),
            'owningBusinessVersion' => ['recordType' => 'design-drawing-revision', 'recordId' => self::DESIGN_REVISION_ID, 'businessVersion' => 1],
        ];
        $this->insertIfAbsent('design_drawings', self::DESIGN_DRAWING_ID, [
            'id' => self::DESIGN_DRAWING_ID, 'project_id' => $projectId, 'discipline' => 'Structural',
            'drawing_number' => 'SYN-DESIGN-01', 'drawing_number_normalized' => 'SYN-DESIGN-01',
            'title' => 'SYNTHETIC LOCAL PREVIEW: structural design source', 'drawing_type' => 'Construction',
            'scale' => null, 'status' => 'draft', 'command_id' => 'c3000000-0000-4000-8000-000000000056',
            'command_fingerprint' => hash('sha256', 'synthetic-local-preview-design-register'),
            'registered_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'record_version' => 1,
            'business_revision' => 1, 'registered_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->insertIfAbsent('controlled_file_versions', 'site-preview-design-source', [
            'id' => 'site-preview-design-source', 'file_version_id' => self::DESIGN_FILE_VERSION_ID,
            'file_id' => $designEvidence['fileId'], 'filename' => 'synthetic-design-source.pdf', 'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => $designEvidence['objectVersionId'],
            'checksum_sha256' => $designEvidence['checksumSha256'], 'project_id' => $projectId,
            'owning_record_type' => 'design-drawing-revision', 'owning_record_id' => self::DESIGN_REVISION_ID,
            'owning_business_version' => 1, 'lifecycle' => 'original', 'created_at' => now(),
        ]);
        $this->insertIfAbsent('design_drawing_revisions', self::DESIGN_REVISION_ID, [
            'id' => self::DESIGN_REVISION_ID, 'project_id' => $projectId, 'drawing_id' => self::DESIGN_DRAWING_ID,
            'discipline' => 'Structural', 'revision_code' => 'SYN', 'revision_code_normalized' => 'SYN',
            'file_version_id' => self::DESIGN_FILE_VERSION_ID, 'evidence_ref' => json_encode(['fileVersionId' => self::DESIGN_FILE_VERSION_ID], JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID, 'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'evidence_uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID, 'evidence_uploaded_at' => now(), 'status' => 'draft',
            'record_version' => 1, 'business_revision' => 1, 'command_id' => 'c3000000-0000-4000-8000-000000000057',
            'command_fingerprint' => hash('sha256', 'synthetic-local-preview-design-revision'), 'recorded_at' => now(), 'created_at' => now(), 'updated_at' => now(),
        ]);
        $this->insertIfAbsent('controlled_file_versions', 'site-preview-shop-drawing', [
            'id' => 'site-preview-shop-drawing', 'file_version_id' => self::SHOP_DRAWING_FILE_VERSION_ID,
            'file_id' => 'c3000000-0000-4000-8000-000000000060', 'filename' => 'synthetic-shop-drawing.pdf', 'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONTRACTOR_ACCOUNT_ID,
            'uploader_company_id' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
            'server_recorded_at' => now(), 'object_version_id' => 'synthetic-local-preview-shop-v1',
            'checksum_sha256' => hash('sha256', 'synthetic local preview shop drawing'), 'project_id' => $projectId,
            'scope_company_id' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
            'scope_contract_id' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID,
            'owning_record_type' => 'shop-drawing', 'owning_record_id' => self::DRAWING_ID,
            'owning_business_version' => 1, 'lifecycle' => 'original',
            'source_design_evidence_ref' => json_encode($designEvidence, JSON_THROW_ON_ERROR),
            'created_at' => now(),
        ]);
    }

    private function removeSyntheticDesignApproval(): bool
    {
        $decision = DB::table('design_revision_ceo_decisions')->where('id', 'c3000000-0000-4000-8000-000000000058')->first();
        if ($decision === null) {
            return false;
        }

        $expectedResult = ['synthetic' => true, 'reason' => 'Local Site workflow preview prerequisite'];
        if ($decision->project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
            || $decision->drawing_id !== self::DESIGN_DRAWING_ID
            || $decision->revision_id !== self::DESIGN_REVISION_ID
            || $decision->owner_company_id !== LocalSiteTeamPreviewContractSeeder::OWNER_COMPANY_ID
            || $decision->technical_signer_customer_account_id !== self::CONSULTANT_ACCOUNT_ID
            || $decision->decided_by_customer_account_id !== self::OWNER_ACCOUNT_ID
            || $decision->decision !== 'approved'
            || $decision->reason !== 'SYNTHETIC LOCAL PREVIEW prerequisite only; no real design approval is represented.'
            || (int) $decision->source_business_version !== 1 || (int) $decision->result_record_version !== 1
            || $decision->command_id !== 'c3000000-0000-4000-8000-000000000059'
            || $decision->command_fingerprint !== hash('sha256', 'synthetic-local-preview-design-approval')
            || $this->canonicalizeJson($this->decodeJson($decision->result)) !== $this->canonicalizeJson($expectedResult)) {
            throw new RuntimeException('The deterministic design decision is not the known synthetic fixture; refusing to delete it.');
        }

        DB::table('design_revision_ceo_decisions')->where('id', $decision->id)->delete();

        return true;
    }

    private function resetSyntheticDesignRevisionToDraft(bool $syntheticApprovalRemoved): void
    {
        $revision = DB::table('design_drawing_revisions')->where('id', self::DESIGN_REVISION_ID)->first();
        if ($revision === null || $revision->status === 'draft') {
            return;
        }

        if (! $syntheticApprovalRemoved || $revision->project_id !== LocalSiteTeamPreviewContractSeeder::PROJECT_ID
            || $revision->drawing_id !== self::DESIGN_DRAWING_ID
            || $revision->recorded_by_customer_account_id !== self::CONSULTANT_ACCOUNT_ID
            || $revision->command_id !== 'c3000000-0000-4000-8000-000000000057'
            || $revision->command_fingerprint !== hash('sha256', 'synthetic-local-preview-design-revision')
            || $revision->status !== 'approved' || (int) $revision->record_version !== 1
            || (int) $revision->business_revision !== 1) {
            throw new RuntimeException('The deterministic design revision has changed; refusing to rewrite a non-preview approval.');
        }

        DB::table('design_drawing_revisions')->where('id', self::DESIGN_REVISION_ID)->update([
            'status' => 'draft',
            'updated_at' => now(),
        ]);
    }

    /** @return array<string,mixed> */
    private function shopDrawingEvidenceRef(): array
    {
        return [
            'fileVersionId' => self::SHOP_DRAWING_FILE_VERSION_ID,
            'fileId' => 'c3000000-0000-4000-8000-000000000060',
            'objectVersionId' => 'synthetic-local-preview-shop-v1',
            'checksumSha256' => hash('sha256', 'synthetic local preview shop drawing'),
            'scope' => [
                'projectId' => LocalSiteTeamPreviewContractSeeder::PROJECT_ID,
                'companyId' => LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID,
                'contractId' => LocalSiteTeamPreviewContractSeeder::CONTRACT_ID,
            ],
            'owningBusinessVersion' => ['recordType' => 'shop-drawing', 'recordId' => self::DRAWING_ID, 'businessVersion' => 1],
        ];
    }

    /** @param array<string, mixed> $values */
    private function insertIfAbsent(string $table, string $id, array $values): void
    {
        $existing = DB::table($table)->where('id', $id)->first();
        if ($existing === null) {
            DB::table($table)->insert($values);

            return;
        }
        foreach ($values as $key => $value) {
            if ($this->isGeneratedTemporalField($key)) {
                $stored = $existing->{$key};
                if (($stored === null) !== ($value === null)) {
                    throw new RuntimeException('A deterministic Site preview fixture has a missing temporal value in '.$table.'.');
                }

                if ($stored !== null) {
                    $timestamp = Carbon::parse($stored);
                    if ($key === 'due_at' && ! $timestamp->isFuture()) {
                        throw new RuntimeException('A deterministic Site preview fixture has a non-future deadline in '.$table.'.');
                    }
                    if ($key === 'effective_from' && $timestamp->isAfter(now())) {
                        throw new RuntimeException('A deterministic Site preview fixture has a future effective start in '.$table.'.');
                    }
                    if ($key === 'effective_until' && ! $timestamp->isFuture()) {
                        throw new RuntimeException('A deterministic Site preview fixture has an expired effective window in '.$table.'.');
                    }
                }

                continue;
            }

            if (! $this->sameStoredValue($existing->{$key}, $value)) {
                throw new RuntimeException('A deterministic Site preview fixture ID conflicts with another record in '.$table.'.');
            }
        }
    }

    private function isGeneratedTemporalField(string $field): bool
    {
        return in_array($field, ['created_at', 'updated_at', 'server_recorded_at', 'effective_from', 'effective_until', 'submitted_at', 'reviewed_at', 'registered_at', 'recorded_at', 'evidence_uploaded_at', 'decided_at', 'due_at', 'inspection_date', 'effective_date'], true);
    }

    private function sameStoredValue(mixed $actual, mixed $expected): bool
    {
        if ($expected === null || $actual === null) {
            return $actual === $expected;
        }

        if (is_numeric($expected)) {
            return is_numeric($actual) && (float) $actual === (float) $expected;
        }

        if (is_string($actual) && is_string($expected)) {
            $actualJson = json_decode($actual, true);
            $expectedJson = json_decode($expected, true);
            if (json_last_error() === JSON_ERROR_NONE) {
                $actualIsJson = true;
            } else {
                $actualIsJson = false;
            }

            json_decode($expected, true);
            $expectedIsJson = json_last_error() === JSON_ERROR_NONE;
            if ($actualIsJson && $expectedIsJson) {
                return $this->canonicalizeJson($actualJson) === $this->canonicalizeJson($expectedJson);
            }
        }

        return $actual === $expected;
    }

    private function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }

        foreach ($value as $key => $nested) {
            $value[$key] = $this->canonicalizeJson($nested);
        }

        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    /** @return array<string|int, mixed>|null */
    private function decodeJson(mixed $value): ?array
    {
        if ($value === null) {
            return null;
        }

        $decoded = is_array($value) ? $value : json_decode((string) $value, true, flags: JSON_THROW_ON_ERROR);

        return is_array($decoded) ? $decoded : null;
    }
}
