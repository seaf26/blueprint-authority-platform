<?php

namespace Database\Seeders;

use App\Models\User;
use App\Modules\ControlledEvidence\Services\PrivateEvidenceObjectStore;
use Illuminate\Database\Seeder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Env;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use RuntimeException;
use Throwable;

/** Synthetic, local-only Design revision preview data for authenticated browser review. */
final class LocalDesignRevisionPreviewSeeder extends Seeder
{
    private const OWNER_COMPANY_ID = '6df56d0f-d322-4fd6-88cb-2cad446ad643';

    private const OWNER_ACCOUNT_ID = 'd3ff46d0-ec08-4728-973a-b863b3424d25';

    private const CONSULTANT_COMPANY_ID = 'c4100000-0000-4000-8000-000000000001';

    private const CONSULTANT_ACCOUNT_ID = 'c4100000-0000-4000-8000-000000000002';

    private const DOCUMENT_CONTROLLER_ACCOUNT_ID = 'c4100000-0000-4000-8000-00000000000a';

    private const OWNER_REVIEWER_ACCOUNT_ID = 'c4100000-0000-4000-8000-00000000000c';

    private const OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID = 'c4100000-0000-4000-8000-00000000000e';

    private const OWNER_CEO_ACCOUNT_ID = 'c4100000-0000-4000-8000-000000000013';

    private const PROJECT_DIRECTOR_ACCOUNT_ID = 'c4100000-0000-4000-8000-000000000015';

    private const PROJECT_ID = 'fb2d6a10-59f9-4ed7-9e02-471d263e8877';

    private const GRANT_ID = 'c4100000-0000-4000-8000-000000000003';

    private const ACTION_GRANT_ID = 'c4100000-0000-4000-8000-000000000011';

    private const DISCIPLINE_ASSIGNMENT_ID = 'c4100000-0000-4000-8000-000000000012';

    private const DOCUMENT_CONTROLLER_GRANT_ID = 'c4100000-0000-4000-8000-00000000000b';

    private const OWNER_REVIEWER_GRANT_ID = 'c4100000-0000-4000-8000-00000000000d';

    private const OWNER_DOCUMENT_CONTROLLER_GRANT_ID = 'c4100000-0000-4000-8000-00000000000f';

    private const OWNER_CEO_GRANT_ID = 'c4100000-0000-4000-8000-000000000014';

    private const PROJECT_DIRECTOR_GRANT_ID = 'c4100000-0000-4000-8000-000000000016';

    private const APPOINTMENT_ID = 'c4100000-0000-4000-8000-000000000004';

    private const TENDER_PREVIEW_APPOINTMENT_ID = 'c4100000-0000-4000-8000-000000000017';

    private const DRAWING_ID = 'c4100000-0000-4000-8000-000000000005';

    private const REVISION_ID = 'c4100000-0000-4000-8000-000000000006';

    private const FILE_VERSION_ID = 'c4100000-0000-4000-8000-000000000007';

    private const FILE_ID = 'c4100000-0000-4000-8000-000000000008';

    private const OBJECT_VERSION_ID = 'design-preview-c410000000000000000000000000000007-v1';

    private const EMAIL = 'preview.design-consultant@example.test';

    private const DOCUMENT_CONTROLLER_EMAIL = 'preview.design-document-controller@example.test';

    private const OWNER_REVIEWER_EMAIL = 'preview.design-owner-reviewer@example.test';

    private const OWNER_DOCUMENT_CONTROLLER_EMAIL = 'preview.design-owner-document-controller@example.test';

    private const OWNER_CEO_EMAIL = 'preview.design-owner-ceo@example.test';

    private const PROJECT_DIRECTOR_EMAIL = 'preview.design-project-director@example.test';

    private const ROLE_ID = 'consultant-discipline-engineer';

    private const DOCUMENT_CONTROLLER_ROLE_ID = 'consultant-document-controller';

    private const PROJECT_DIRECTOR_ROLE_ID = 'consultant-project-director';

    private const OBJECT_PATH = 'controlled-evidence/originals/'.self::OBJECT_VERSION_ID;

    public function run(): void
    {
        $this->guardLocalDatabase();

        $password = Env::get('DESIGN_PREVIEW_PASSWORD');
        if ($password === null) {
            $password = Env::get('SITE_PREVIEW_PASSWORD');
        }
        if (! is_string($password) || strlen($password) < 16) {
            throw new RuntimeException('Set DESIGN_PREVIEW_PASSWORD or SITE_PREVIEW_PASSWORD to a private password of at least 16 characters before seeding.');
        }

        $this->assertOwnerProjectPrerequisite();

        $bytes = $this->syntheticPdfBytes();
        $checksum = hash('sha256', $bytes);
        $objects = app(PrivateEvidenceObjectStore::class);
        $createdObject = false;

        try {
            DB::transaction(function () use ($password, $bytes, $checksum, $objects, &$createdObject): void {
                $this->ensureConsultantCompany();
                $this->ensureConsultantAccount();
                $this->ensureLogin($password);
                $this->ensureGrant();
                $this->ensureActionGrant();
                $this->ensureProjectDirectorAccount();
                $this->ensureProjectDirectorLogin($password);
                $this->ensureProjectDirectorGrant();
                $this->ensureDocumentControllerAccount();
                $this->ensureDocumentControllerLogin($password);
                $this->ensureDocumentControllerGrant();
                $this->ensureOwnerReviewerAccount();
                $this->ensureOwnerReviewerLogin($password);
                $this->ensureOwnerReviewerGrant();
                $this->ensureOwnerCeoAccount();
                $this->ensureOwnerCeoLogin($password);
                $this->ensureOwnerCeoGrant();
                $this->ensureOwnerDocumentControllerAccount();
                $this->ensureOwnerDocumentControllerLogin($password);
                $this->ensureOwnerDocumentControllerGrant();
                $this->ensureAppointment();
                $this->ensureTenderPreviewAppointment();
                $this->ensureDisciplineAssignment();
                $this->ensureDrawing();

                $fileVersion = DB::table('controlled_file_versions')->where('file_version_id', self::FILE_VERSION_ID)->first();
                if ($fileVersion !== null) {
                    $this->assertFileVersion($fileVersion, $checksum);
                    $stream = $objects->open(self::OBJECT_VERSION_ID, $checksum);
                    if (! is_resource($stream)) {
                        throw new RuntimeException('The existing synthetic Design preview private object is unavailable or has a checksum mismatch.');
                    }
                    fclose($stream);
                } else {
                    $this->storeOrReusePrivateObject($objects, $bytes, $checksum, $createdObject);
                    $this->insertFileVersion($checksum);
                }

                $this->ensureRevision($checksum);
            });
        } catch (Throwable $exception) {
            if ($createdObject && ! DB::table('controlled_file_versions')->where('file_version_id', self::FILE_VERSION_ID)->exists()) {
                $objects->discardUncommitted(self::OBJECT_VERSION_ID);
            }

            throw $exception;
        }
    }

    private function guardLocalDatabase(): void
    {
        $connection = DB::connection();
        if (! app()->environment('local')
            || $connection->getDriverName() !== 'mysql'
            || $connection->getDatabaseName() !== 'blueprint_authority_platform_local'
            || ! in_array($connection->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)
            || ! is_array(config('filesystems.disks.local'))
            || (config('filesystems.disks.local.driver') !== 'local')) {
            throw new RuntimeException('Design preview seeding requires APP_ENV=local and the loopback blueprint_authority_platform_local MySQL database.');
        }
    }

    private function assertOwnerProjectPrerequisite(): void
    {
        $project = DB::table('projects')->where('id', self::PROJECT_ID)->first();
        $ownerCompany = DB::table('companies')->where('id', self::OWNER_COMPANY_ID)->first();
        $owner = DB::table('customer_accounts')->where('id', self::OWNER_ACCOUNT_ID)->first();

        if ($project === null || $project->owner_company_id !== self::OWNER_COMPANY_ID
            || $ownerCompany === null || $ownerCompany->status !== 'active'
            || $owner === null || $owner->company_id !== self::OWNER_COMPANY_ID || $owner->status !== 'active') {
            throw new RuntimeException('The expected synthetic local preview project, Owner company, and Owner account were not found unchanged.');
        }
    }

    private function ensureConsultantCompany(): void
    {
        $company = DB::table('companies')->where('id', self::CONSULTANT_COMPANY_ID)->first();
        if ($company !== null) {
            if ($company->label !== 'Synthetic Local Design Preview Consultant'
                || $this->decodeJson($company->company_types) !== ['Consultant']
                || $company->status !== 'active' || (int) $company->record_version !== 1) {
                throw new RuntimeException('The deterministic Design preview Consultant company ID conflicts with another company.');
            }

            return;
        }

        DB::table('companies')->insert([
            'id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Local Design Preview Consultant',
            'company_types' => json_encode(['Consultant'], JSON_THROW_ON_ERROR),
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureConsultantAccount(): void
    {
        $account = DB::table('customer_accounts')->where('id', self::CONSULTANT_ACCOUNT_ID)->first();
        if ($account !== null) {
            if ($account->company_id !== self::CONSULTANT_COMPANY_ID
                || $account->label !== 'Synthetic Local Design Preview Consultant'
                || $account->status !== 'active' || (int) $account->record_version !== 1) {
                throw new RuntimeException('The deterministic Design preview customer account ID conflicts with another account.');
            }

            return;
        }

        DB::table('customer_accounts')->insert([
            'id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Local Design Preview Consultant',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')
            ->where('customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->first();
        $user = User::query()->where('email', self::EMAIL)->first();

        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id
                || $user->name !== 'Synthetic Local Design Preview Consultant') {
                throw new RuntimeException('The deterministic Design preview login is linked to a different identity.');
            }

            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }

        if ($user !== null) {
            throw new RuntimeException('The Design preview login email already exists without its expected preview account link.');
        }

        $user = User::query()->create([
            'name' => 'Synthetic Local Design Preview Consultant',
            'email' => self::EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureGrant(): void
    {
        $existing = DB::table('scoped_access_grants')->where('id', self::GRANT_ID)->first();
        if ($existing !== null) {
            $context = $this->decodeJson($existing->context);
            $canonicalContext = ['phase' => 'Design', 'designDisciplines' => ['structural']];
            $legacyContext = ['phase' => 'Design', 'designDisciplines' => ['Structural']];
            if ($existing->customer_account_id !== self::CONSULTANT_ACCOUNT_ID
                || $existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->role_id !== self::ROLE_ID
                || $this->decodeJson($existing->permission_ids) !== ['design.workspace.read']
                || (! $this->jsonMatches($context, $canonicalContext) && ! $this->jsonMatches($context, $legacyContext))
                || $this->decodeJson($existing->restrictions) !== ['recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design preview grant conflicts with another or stale grant.');
            }

            if ($this->jsonMatches($context, $legacyContext)) {
                $updated = DB::table('scoped_access_grants')->where('id', self::GRANT_ID)->update([
                    'context' => json_encode($canonicalContext, JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                ]);
                if ($updated !== 1) {
                    throw new RuntimeException('The legacy Design preview read grant context could not be normalized safely.');
                }
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::GRANT_ID,
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => self::ROLE_ID,
            'permission_ids' => json_encode(['design.workspace.read'], JSON_THROW_ON_ERROR),
            'context' => json_encode(['phase' => 'Design', 'designDisciplines' => ['structural']], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureActionGrant(): void
    {
        $permissions = [
            'design.drawing.register',
            'design.revision.upload',
            'design.comment.respond',
            'design.comment.resolve',
            'design.concept.submit',
        ];
        $existing = DB::table('scoped_access_grants')->where('id', self::ACTION_GRANT_ID)->lockForUpdate()->first();
        if ($existing !== null) {
            $existingPermissions = $this->decodeJson($existing->permission_ids);
            $existingVersions = [(int) $existing->grant_version, (int) $existing->record_version];
            $allowedVersions = $existingPermissions === $permissions ? [[1, 1], [2, 2]] : [[1, 1]];
            if ($existing->customer_account_id !== self::CONSULTANT_ACCOUNT_ID
                || $existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->role_id !== self::ROLE_ID
                || ! in_array($existingPermissions, [
                    ['design.drawing.register', 'design.revision.upload'],
                    ['design.drawing.register', 'design.revision.upload', 'design.comment.respond', 'design.comment.resolve'],
                    $permissions,
                ], true)
                || ! $this->jsonMatches($this->decodeJson($existing->context), ['phase' => 'Design', 'designDisciplines' => ['structural']])
                || $this->decodeJson($existing->restrictions) !== ['recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || ! in_array($existingVersions, $allowedVersions, true)
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design preview action grant conflicts with another or stale grant.');
            }

            if (in_array($this->decodeJson($existing->permission_ids), [
                ['design.drawing.register', 'design.revision.upload'],
                ['design.drawing.register', 'design.revision.upload', 'design.comment.respond', 'design.comment.resolve'],
            ], true)) {
                $updated = DB::table('scoped_access_grants')->where('id', self::ACTION_GRANT_ID)
                    ->where('customer_account_id', self::CONSULTANT_ACCOUNT_ID)
                    ->update([
                        'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
                        'grant_version' => 2,
                        'record_version' => 2,
                        'updated_at' => now(),
                    ]);
                if ($updated !== 1) {
                    throw new RuntimeException('The deterministic Design preview action grant could not be upgraded safely.');
                }
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::ACTION_GRANT_ID,
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => self::ROLE_ID,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode(['phase' => 'Design', 'designDisciplines' => ['structural']], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureProjectDirectorAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::PROJECT_DIRECTOR_ACCOUNT_ID)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->label !== 'Synthetic Local Design Project Director'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Design Project Director preview account conflicts with another account.');
            }

            return;
        }

        DB::table('customer_accounts')->insert([
            'id' => self::PROJECT_DIRECTOR_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Local Design Project Director',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureProjectDirectorLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', self::PROJECT_DIRECTOR_ACCOUNT_ID)->first();
        $user = User::query()->where('email', self::PROJECT_DIRECTOR_EMAIL)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id
                || $user->name !== 'Synthetic Local Design Project Director') {
                throw new RuntimeException('The deterministic Design Project Director login is linked to a different identity.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if ($user !== null) {
            throw new RuntimeException('The Design Project Director preview email exists without its expected account link.');
        }
        $user = User::query()->create([
            'name' => 'Synthetic Local Design Project Director',
            'email' => self::PROJECT_DIRECTOR_EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::PROJECT_DIRECTOR_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureProjectDirectorGrant(): void
    {
        $permissions = ['design.dependency.record', 'design.dependency.close', 'design.workspace.read'];
        $existing = DB::table('scoped_access_grants')->where('id', self::PROJECT_DIRECTOR_GRANT_ID)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== self::PROJECT_DIRECTOR_ACCOUNT_ID
                || $existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->role_id !== self::PROJECT_DIRECTOR_ROLE_ID
                || $this->decodeJson($existing->permission_ids) !== $permissions
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design Project Director preview grant conflicts with another or stale grant.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::PROJECT_DIRECTOR_GRANT_ID,
            'customer_account_id' => self::PROJECT_DIRECTOR_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => self::PROJECT_DIRECTOR_ROLE_ID,
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureAppointment(): void
    {
        $existing = DB::table('design_appointments')->where('id', self::APPOINTMENT_ID)->first();
        if ($existing !== null) {
            $existingRoles = $this->decodeJson($existing->authorised_role_ids);
            $priorPreviewRoles = [self::ROLE_ID, self::DOCUMENT_CONTROLLER_ROLE_ID, self::PROJECT_DIRECTOR_ROLE_ID];
            $previewRoles = [...$priorPreviewRoles, 'design-project-director'];
            if ($existing->project_id !== self::PROJECT_ID
                || $existing->consultant_company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->source_agreement_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW'
                || $existing->source_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-APPOINTMENT'
                || ! in_array($existingRoles, [[self::ROLE_ID], [self::ROLE_ID, self::DOCUMENT_CONTROLLER_ROLE_ID], $priorPreviewRoles, $previewRoles], true)
                || (int) $existing->record_version !== 1 || $existing->status !== 'active'
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design preview appointment conflicts with another or stale appointment.');
            }

            return;
        }

        DB::table('design_appointments')->insert([
            'id' => self::APPOINTMENT_ID,
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'SYNTHETIC-LOCAL-DESIGN-PREVIEW',
            'source_ref' => 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-APPOINTMENT',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addYears(2),
            'status' => 'active',
            'authorised_role_ids' => json_encode([self::ROLE_ID, self::DOCUMENT_CONTROLLER_ROLE_ID, self::PROJECT_DIRECTOR_ROLE_ID], JSON_THROW_ON_ERROR),
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureTenderPreviewAppointment(): void
    {
        $existing = DB::table('design_appointments')->where('id', self::TENDER_PREVIEW_APPOINTMENT_ID)->first();
        if ($existing !== null) {
            if ($existing->project_id !== self::PROJECT_ID
                || $existing->consultant_company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->source_agreement_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW'
                || $existing->source_ref !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-TENDER-ROLE-APPOINTMENT'
                || $this->decodeJson($existing->authorised_role_ids) !== ['design-project-director']
                || (int) $existing->record_version !== 1 || $existing->status !== 'active'
                || Carbon::parse($existing->effective_from)->isFuture()
                || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design preview Tender-role appointment conflicts with another or stale appointment.');
            }

            return;
        }

        DB::table('design_appointments')->insert([
            'id' => self::TENDER_PREVIEW_APPOINTMENT_ID,
            'project_id' => self::PROJECT_ID,
            'consultant_company_id' => self::CONSULTANT_COMPANY_ID,
            'source_agreement_ref' => 'SYNTHETIC-LOCAL-DESIGN-PREVIEW',
            'source_ref' => 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-TENDER-ROLE-APPOINTMENT',
            'effective_from' => now()->subMinute(),
            'effective_until' => now()->addYears(2),
            'status' => 'active',
            'authorised_role_ids' => json_encode(['design-project-director'], JSON_THROW_ON_ERROR),
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureDisciplineAssignment(): void
    {
        $existing = DB::table('design_discipline_assignments')
            ->where('id', self::DISCIPLINE_ASSIGNMENT_ID)
            ->first();
        $existingScope = DB::table('design_discipline_assignments')
            ->where('project_id', self::PROJECT_ID)
            ->where('customer_account_id', self::CONSULTANT_ACCOUNT_ID)
            ->where('discipline', 'structural')
            ->first();

        if ($existing !== null) {
            if ($existing->project_id !== self::PROJECT_ID
                || $existing->customer_account_id !== self::CONSULTANT_ACCOUNT_ID
                || $existing->discipline !== 'structural'
                || $existing->status !== 'active'
                || (int) $existing->record_version !== 1
                || ($existingScope !== null && $existingScope->id !== self::DISCIPLINE_ASSIGNMENT_ID)) {
                throw new RuntimeException('The deterministic Design preview discipline assignment conflicts with another or stale assignment.');
            }

            return;
        }

        if ($existingScope !== null) {
            throw new RuntimeException('A Design preview Structural assignment already exists under an unexpected ID.');
        }

        DB::table('design_discipline_assignments')->insert([
            'id' => self::DISCIPLINE_ASSIGNMENT_ID,
            'project_id' => self::PROJECT_ID,
            'customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'discipline' => 'structural',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureDocumentControllerAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::DOCUMENT_CONTROLLER_ACCOUNT_ID)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->label !== 'Synthetic Local Design Document Controller'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Design Document Controller preview account conflicts with another account.');
            }

            return;
        }
        DB::table('customer_accounts')->insert([
            'id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'label' => 'Synthetic Local Design Document Controller',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureDocumentControllerLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', self::DOCUMENT_CONTROLLER_ACCOUNT_ID)->first();
        $user = User::query()->where('email', self::DOCUMENT_CONTROLLER_EMAIL)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id || $user->name !== 'Synthetic Local Design Document Controller') {
                throw new RuntimeException('The deterministic Design Document Controller login is linked to a different identity.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if ($user !== null) {
            throw new RuntimeException('The Design Document Controller preview email exists without its expected account link.');
        }
        $user = User::query()->create([
            'name' => 'Synthetic Local Design Document Controller',
            'email' => self::DOCUMENT_CONTROLLER_EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureDocumentControllerGrant(): void
    {
        $existing = DB::table('scoped_access_grants')->where('id', self::DOCUMENT_CONTROLLER_GRANT_ID)->first();
        if ($existing !== null) {
            $context = $this->decodeJson($existing->context);
            $canonicalContext = ['phase' => 'Design', 'designDisciplines' => ['structural']];
            $legacyContext = ['phase' => 'Design', 'designDisciplines' => ['Structural']];
            if ($existing->customer_account_id !== self::DOCUMENT_CONTROLLER_ACCOUNT_ID
                || $existing->company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->role_id !== self::DOCUMENT_CONTROLLER_ROLE_ID
                || $this->decodeJson($existing->permission_ids) !== ['design.transmittal.issue', 'design.workspace.read']
                || (! $this->jsonMatches($context, $canonicalContext) && ! $this->jsonMatches($context, $legacyContext))
                || $this->decodeJson($existing->restrictions) !== ['recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design Document Controller preview grant conflicts with another or stale grant.');
            }

            if ($this->jsonMatches($context, $legacyContext)) {
                $updated = DB::table('scoped_access_grants')->where('id', self::DOCUMENT_CONTROLLER_GRANT_ID)->update([
                    'context' => json_encode($canonicalContext, JSON_THROW_ON_ERROR),
                    'updated_at' => now(),
                ]);
                if ($updated !== 1) {
                    throw new RuntimeException('The legacy Design Document Controller context could not be normalized safely.');
                }
            }

            return;
        }
        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::DOCUMENT_CONTROLLER_GRANT_ID,
            'customer_account_id' => self::DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'company_id' => self::CONSULTANT_COMPANY_ID,
            'role_id' => self::DOCUMENT_CONTROLLER_ROLE_ID,
            'permission_ids' => json_encode(['design.transmittal.issue', 'design.workspace.read'], JSON_THROW_ON_ERROR),
            'context' => json_encode(['phase' => 'Design', 'designDisciplines' => ['structural']], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureOwnerReviewerAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::OWNER_REVIEWER_ACCOUNT_ID)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->label !== 'Synthetic Local Design Owner Reviewer'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Design Owner Reviewer preview account conflicts with another account.');
            }

            return;
        }
        DB::table('customer_accounts')->insert([
            'id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Local Design Owner Reviewer',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerReviewerLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)->first();
        $user = User::query()->where('email', self::OWNER_REVIEWER_EMAIL)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id || $user->name !== 'Synthetic Local Design Owner Reviewer') {
                throw new RuntimeException('The deterministic Design Owner Reviewer login is linked to a different identity.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if ($user !== null) {
            throw new RuntimeException('The Design Owner Reviewer preview email exists without its expected account link.');
        }
        $user = User::query()->create([
            'name' => 'Synthetic Local Design Owner Reviewer',
            'email' => self::OWNER_REVIEWER_EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerReviewerGrant(): void
    {
        $permissions = [
            'design.workspace.read',
            'design.signoff.record',
            'design.comment.raise',
            'design.comment.close',
            'design.comment.dispute',
            'design.concept.approve',
        ];
        $existing = DB::table('scoped_access_grants')->where('id', self::OWNER_REVIEWER_GRANT_ID)->lockForUpdate()->first();
        if ($existing !== null) {
            $existingPermissions = $this->decodeJson($existing->permission_ids);
            $existingVersions = [(int) $existing->grant_version, (int) $existing->record_version];
            $allowedVersions = $existingPermissions === $permissions ? [[1, 1], [2, 2]] : [[1, 1]];
            if ($existing->customer_account_id !== self::OWNER_REVIEWER_ACCOUNT_ID
                || $existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->role_id !== 'owner-technical-reviewer'
                || ! in_array($existingPermissions, [
                    ['design.workspace.read'],
                    ['design.workspace.read', 'design.signoff.record'],
                    ['design.workspace.read', 'design.signoff.record', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute'],
                    $permissions,
                ], true)
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || ! in_array($existingVersions, $allowedVersions, true)
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design Owner Reviewer preview grant conflicts with another or stale grant.');
            }

            if (in_array($this->decodeJson($existing->permission_ids), [
                ['design.workspace.read'],
                ['design.workspace.read', 'design.signoff.record'],
                ['design.workspace.read', 'design.signoff.record', 'design.comment.raise', 'design.comment.close', 'design.comment.dispute'],
            ], true)) {
                $updated = DB::table('scoped_access_grants')->where('id', self::OWNER_REVIEWER_GRANT_ID)
                    ->where('customer_account_id', self::OWNER_REVIEWER_ACCOUNT_ID)
                    ->update([
                        'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
                        'grant_version' => 2,
                        'record_version' => 2,
                        'updated_at' => now(),
                    ]);
                if ($updated !== 1) {
                    throw new RuntimeException('The Design Owner Reviewer preview grant could not be upgraded safely.');
                }
            }

            return;
        }
        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::OWNER_REVIEWER_GRANT_ID,
            'customer_account_id' => self::OWNER_REVIEWER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-technical-reviewer',
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureOwnerCeoAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::OWNER_CEO_ACCOUNT_ID)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->label !== 'Synthetic Local Design Owner CEO'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Design Owner CEO preview account conflicts with another account.');
            }

            return;
        }

        DB::table('customer_accounts')->insert([
            'id' => self::OWNER_CEO_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Local Design Owner CEO',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerCeoLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_CEO_ACCOUNT_ID)->first();
        $user = User::query()->where('email', self::OWNER_CEO_EMAIL)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id || $user->name !== 'Synthetic Local Design Owner CEO') {
                throw new RuntimeException('The deterministic Design Owner CEO preview login is linked to a different identity.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }

        if ($user !== null) {
            throw new RuntimeException('The Design Owner CEO preview email exists without its expected account link.');
        }

        $user = User::query()->create([
            'name' => 'Synthetic Local Design Owner CEO',
            'email' => self::OWNER_CEO_EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::OWNER_CEO_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerCeoGrant(): void
    {
        $permissions = ['design.workspace.read', 'design.ceo.approve', 'design.ceo.reject'];
        $existing = DB::table('scoped_access_grants')->where('id', self::OWNER_CEO_GRANT_ID)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== self::OWNER_CEO_ACCOUNT_ID
                || $existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->role_id !== 'owner-ceo'
                || $this->decodeJson($existing->permission_ids) !== $permissions
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design Owner CEO preview grant conflicts with another or stale grant.');
            }

            return;
        }

        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::OWNER_CEO_GRANT_ID,
            'customer_account_id' => self::OWNER_CEO_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-ceo',
            'permission_ids' => json_encode($permissions, JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureOwnerDocumentControllerAccount(): void
    {
        $existing = DB::table('customer_accounts')->where('id', self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID)->first();
        if ($existing !== null) {
            if ($existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->label !== 'Synthetic Local Design Owner Document Controller'
                || $existing->status !== 'active' || (int) $existing->record_version !== 1) {
                throw new RuntimeException('The deterministic Design Owner Document Controller preview account conflicts with another account.');
            }

            return;
        }
        DB::table('customer_accounts')->insert([
            'id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'label' => 'Synthetic Local Design Owner Document Controller',
            'status' => 'active',
            'record_version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerDocumentControllerLogin(string $password): void
    {
        $identity = DB::table('customer_account_login_identities')->where('customer_account_id', self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID)->first();
        $user = User::query()->where('email', self::OWNER_DOCUMENT_CONTROLLER_EMAIL)->first();
        if ($identity !== null) {
            if ($user === null || (int) $identity->user_id !== (int) $user->id || $user->name !== 'Synthetic Local Design Owner Document Controller') {
                throw new RuntimeException('The deterministic Design Owner Document Controller login is linked to a different identity.');
            }
            $user->forceFill(['password' => Hash::make($password)])->save();

            return;
        }
        if ($user !== null) {
            throw new RuntimeException('The Design Owner Document Controller preview email exists without its expected account link.');
        }
        $user = User::query()->create([
            'name' => 'Synthetic Local Design Owner Document Controller',
            'email' => self::OWNER_DOCUMENT_CONTROLLER_EMAIL,
            'password' => Hash::make($password),
        ]);
        DB::table('customer_account_login_identities')->insert([
            'customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'user_id' => $user->id,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function ensureOwnerDocumentControllerGrant(): void
    {
        $existing = DB::table('scoped_access_grants')->where('id', self::OWNER_DOCUMENT_CONTROLLER_GRANT_ID)->first();
        if ($existing !== null) {
            if ($existing->customer_account_id !== self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID
                || $existing->company_id !== self::OWNER_COMPANY_ID
                || $existing->role_id !== 'owner-document-controller'
                || $this->decodeJson($existing->permission_ids) !== ['design.transmittal.receive']
                || $this->decodeJson($existing->context) !== []
                || $this->decodeJson($existing->restrictions) !== ['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']]
                || $existing->scope_kind !== 'project' || $existing->scope_project_id !== self::PROJECT_ID
                || $existing->scope_company_id !== null || $existing->scope_tender_id !== null || $existing->scope_contract_id !== null
                || $existing->grantor_customer_account_id !== self::OWNER_ACCOUNT_ID
                || (int) $existing->grant_version !== 1 || (int) $existing->record_version !== 1
                || $existing->status !== 'active' || $existing->revoked_at !== null
                || Carbon::parse($existing->effective_from)->isFuture() || ! Carbon::parse($existing->effective_until)->isFuture()) {
                throw new RuntimeException('The deterministic Design Owner Document Controller preview grant conflicts with another or stale grant.');
            }

            return;
        }
        $now = now();
        DB::table('scoped_access_grants')->insert([
            'id' => self::OWNER_DOCUMENT_CONTROLLER_GRANT_ID,
            'customer_account_id' => self::OWNER_DOCUMENT_CONTROLLER_ACCOUNT_ID,
            'company_id' => self::OWNER_COMPANY_ID,
            'role_id' => 'owner-document-controller',
            'permission_ids' => json_encode(['design.transmittal.receive'], JSON_THROW_ON_ERROR),
            'context' => json_encode([], JSON_THROW_ON_ERROR),
            'restrictions' => json_encode(['phases' => ['ALL_PHASES'], 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => ['ALL_RECORD_STATES']], JSON_THROW_ON_ERROR),
            'scope_kind' => 'project',
            'scope_company_id' => null,
            'scope_project_id' => self::PROJECT_ID,
            'scope_tender_id' => null,
            'scope_contract_id' => null,
            'effective_from' => $now->copy()->subMinute(),
            'effective_until' => $now->copy()->addYears(2),
            'grantor_customer_account_id' => self::OWNER_ACCOUNT_ID,
            'grant_version' => 1,
            'record_version' => 1,
            'status' => 'active',
            'revoked_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function ensureDrawing(): void
    {
        $existing = DB::table('design_drawings')->where('id', self::DRAWING_ID)->first();
        if ($existing !== null) {
            if ($existing->project_id !== self::PROJECT_ID || ! in_array($existing->discipline, ['structural', 'Structural'], true)
                || $existing->drawing_number !== 'SYN-DESIGN-PREVIEW-01'
                || $existing->drawing_number_normalized !== 'SYN-DESIGN-PREVIEW-01'
                || $existing->title !== 'SYNTHETIC LOCAL DESIGN PREVIEW: structural drawing'
                || $existing->drawing_type !== 'Construction' || $existing->scale !== null || $existing->status !== 'draft'
                || $existing->command_id !== 'c4100000-0000-4000-8000-000000000009'
                || $existing->command_fingerprint !== hash('sha256', 'synthetic-local-design-preview-drawing')
                || $existing->registered_by_customer_account_id !== self::CONSULTANT_ACCOUNT_ID
                || (int) $existing->record_version !== 1 || (int) $existing->business_revision !== 1
                || $existing->registered_at === null) {
                throw new RuntimeException('The deterministic Design preview drawing conflicts with another drawing.');
            }

            if ($existing->discipline === 'Structural') {
                $updated = DB::table('design_drawings')->where('id', self::DRAWING_ID)->where('project_id', self::PROJECT_ID)
                    ->where('discipline', 'Structural')->where('record_version', 1)
                    ->update(['discipline' => 'structural', 'updated_at' => now()]);
                if ($updated !== 1) {
                    throw new RuntimeException('The legacy Design preview drawing discipline could not be normalized safely.');
                }
            }

            return;
        }

        DB::table('design_drawings')->insert([
            'id' => self::DRAWING_ID,
            'project_id' => self::PROJECT_ID,
            'discipline' => 'structural',
            'drawing_number' => 'SYN-DESIGN-PREVIEW-01',
            'drawing_number_normalized' => 'SYN-DESIGN-PREVIEW-01',
            'title' => 'SYNTHETIC LOCAL DESIGN PREVIEW: structural drawing',
            'drawing_type' => 'Construction',
            'scale' => null,
            'status' => 'draft',
            'command_id' => 'c4100000-0000-4000-8000-000000000009',
            'command_fingerprint' => hash('sha256', 'synthetic-local-design-preview-drawing'),
            'registered_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'record_version' => 1,
            'business_revision' => 1,
            'registered_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    private function storeOrReusePrivateObject(PrivateEvidenceObjectStore $objects, string $bytes, string $checksum, bool &$createdObject): void
    {
        $disk = Storage::disk('local');
        if ($disk->exists(self::OBJECT_PATH)) {
            $stream = $objects->open(self::OBJECT_VERSION_ID, $checksum);
            if (! is_resource($stream)) {
                throw new RuntimeException('An unreferenced Design preview private object exists with unexpected bytes; refusing to overwrite it.');
            }
            fclose($stream);

            return;
        }

        $temporaryPath = tempnam(sys_get_temp_dir(), 'design-preview-');
        if ($temporaryPath === false) {
            throw new RuntimeException('A temporary source file for the synthetic Design PDF could not be created.');
        }

        try {
            if (file_put_contents($temporaryPath, $bytes, LOCK_EX) !== strlen($bytes)) {
                throw new RuntimeException('The synthetic Design PDF could not be written to its temporary source file.');
            }
            chmod($temporaryPath, 0600);
            $upload = new UploadedFile($temporaryPath, 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-STR-01.pdf', 'application/pdf', UPLOAD_ERR_OK, true);
            $stored = $objects->store($upload, self::OBJECT_VERSION_ID);
            if (! hash_equals($checksum, $stored->checksumSha256)) {
                $objects->discardUncommitted(self::OBJECT_VERSION_ID);
                throw new RuntimeException('The synthetic Design PDF private object failed checksum verification.');
            }
            $createdObject = true;
        } finally {
            @unlink($temporaryPath);
        }
    }

    private function insertFileVersion(string $checksum): void
    {
        DB::table('controlled_file_versions')->insert([
            'id' => 'design-preview-file-version-'.self::FILE_VERSION_ID,
            'file_version_id' => self::FILE_VERSION_ID,
            'file_id' => self::FILE_ID,
            'filename' => 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-STR-01.pdf',
            'media_type' => 'application/pdf',
            'uploader_actor_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'server_recorded_at' => now(),
            'object_version_id' => self::OBJECT_VERSION_ID,
            'checksum_sha256' => $checksum,
            'project_id' => self::PROJECT_ID,
            'owning_record_type' => 'design-drawing-revision',
            'owning_record_id' => self::REVISION_ID,
            'owning_business_version' => 1,
            'lifecycle' => 'original',
            'created_at' => now(),
        ]);
    }

    private function assertFileVersion(object $version, string $checksum): void
    {
        if ($version->id !== 'design-preview-file-version-'.self::FILE_VERSION_ID
            || $version->file_id !== self::FILE_ID
            || $version->filename !== 'SYNTHETIC-LOCAL-DESIGN-PREVIEW-STR-01.pdf'
            || $version->media_type !== 'application/pdf'
            || $version->uploader_actor_id !== self::CONSULTANT_ACCOUNT_ID
            || $version->uploader_company_id !== self::CONSULTANT_COMPANY_ID
            || $version->object_version_id !== self::OBJECT_VERSION_ID
            || ! hash_equals($checksum, $version->checksum_sha256)
            || $version->project_id !== self::PROJECT_ID
            || $version->owning_record_type !== 'design-drawing-revision'
            || $version->owning_record_id !== self::REVISION_ID
            || (int) $version->owning_business_version !== 1 || $version->lifecycle !== 'original'
            || $version->scope_company_id !== null || $version->scope_contract_id !== null || $version->scope_tender_id !== null) {
            throw new RuntimeException('The deterministic Design preview FileVersion conflicts with immutable metadata.');
        }
    }

    private function ensureRevision(string $checksum): void
    {
        $evidence = [
            'fileVersionId' => self::FILE_VERSION_ID,
            'fileId' => self::FILE_ID,
            'objectVersionId' => self::OBJECT_VERSION_ID,
            'checksumSha256' => $checksum,
            'owningBusinessVersion' => [
                'recordType' => 'design-drawing-revision',
                'recordId' => self::REVISION_ID,
                'businessVersion' => 1,
            ],
        ];
        $existing = DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->first();
        if ($existing !== null) {
            if ($existing->project_id !== self::PROJECT_ID || $existing->drawing_id !== self::DRAWING_ID
                || ! in_array($existing->discipline, ['structural', 'Structural'], true) || $existing->revision_code !== 'SYN-01'
                || $existing->revision_code_normalized !== 'SYN-01' || $existing->file_version_id !== self::FILE_VERSION_ID
                || ! $this->jsonMatches($this->decodeJson($existing->evidence_ref), $evidence)
                || $existing->recorded_by_customer_account_id !== self::CONSULTANT_ACCOUNT_ID
                || $existing->uploader_company_id !== self::CONSULTANT_COMPANY_ID
                || $existing->status !== 'draft' || (int) $existing->record_version !== 1
                || (int) $existing->business_revision !== 1
                || $existing->command_id !== 'c4100000-0000-4000-8000-000000000010'
                || $existing->command_fingerprint !== hash('sha256', 'synthetic-local-design-preview-revision')
                || $existing->recorded_at === null) {
                throw new RuntimeException('The deterministic Design preview revision conflicts with another or non-draft record.');
            }

            if ($existing->discipline === 'Structural') {
                $updated = DB::table('design_drawing_revisions')->where('id', self::REVISION_ID)->where('project_id', self::PROJECT_ID)
                    ->where('drawing_id', self::DRAWING_ID)->where('discipline', 'Structural')->where('record_version', 1)
                    ->update(['discipline' => 'structural', 'updated_at' => now()]);
                if ($updated !== 1) {
                    throw new RuntimeException('The legacy Design preview revision discipline could not be normalized safely.');
                }
            }

            return;
        }

        DB::table('design_drawing_revisions')->insert([
            'id' => self::REVISION_ID,
            'project_id' => self::PROJECT_ID,
            'drawing_id' => self::DRAWING_ID,
            'discipline' => 'structural',
            'revision_code' => 'SYN-01',
            'revision_code_normalized' => 'SYN-01',
            'file_version_id' => self::FILE_VERSION_ID,
            'evidence_ref' => json_encode($evidence, JSON_THROW_ON_ERROR),
            'recorded_by_customer_account_id' => self::CONSULTANT_ACCOUNT_ID,
            'uploader_company_id' => self::CONSULTANT_COMPANY_ID,
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'command_id' => 'c4100000-0000-4000-8000-000000000010',
            'command_fingerprint' => hash('sha256', 'synthetic-local-design-preview-revision'),
            'recorded_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /** @return array<string, mixed> */
    private function decodeJson(string|array|null $value): array
    {
        if (is_array($value)) {
            return $value;
        }

        if (! is_string($value)) {
            return [];
        }

        $decoded = json_decode($value, true);

        return is_array($decoded) ? $decoded : [];
    }

    /** @param array<mixed> $actual
     * @param  array<mixed>  $expected
     */
    private function jsonMatches(array $actual, array $expected): bool
    {
        return $this->canonicalizeJson($actual) === $this->canonicalizeJson($expected);
    }

    /** @param array<mixed> $value
     * @return array<mixed>
     */
    private function canonicalizeJson(array $value): array
    {
        foreach ($value as $key => $item) {
            if (is_array($item)) {
                $value[$key] = $this->canonicalizeJson($item);
            }
        }

        if (! array_is_list($value)) {
            ksort($value);
        }

        return $value;
    }

    private function syntheticPdfBytes(): string
    {
        $stream = 'BT /F1 18 Tf 72 720 Td (SYNTHETIC LOCAL DESIGN PREVIEW) Tj 0 -30 Td /F1 12 Tf (Structural drawing SYN-DESIGN-PREVIEW-01 / revision SYN-01) Tj ET';
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length '.strlen($stream)." >>\nstream\n".$stream."\nendstream",
        ];
        $pdf = "%PDF-1.4\n% synthetic local preview\n";
        $offsets = [0];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
        }
        $xrefOffset = strlen($pdf);
        $pdf .= 'xref'."\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach (array_slice($offsets, 1) as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }
        $pdf .= 'trailer'."\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n".$xrefOffset."\n%%EOF\n";

        return $pdf;
    }
}
