<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use App\Modules\Projects\Models\Project;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class CreateProject
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];

    /** @param array{uiLocale:'en'|'ar'|null,timezone:string|null,currency:string|null,country:string|null} $settings
     * @return array{status:string,projectId?:string,label?:string,ownerCompanyId?:string,creatorCustomerUserId?:int,settings?:array{uiLocale:'en'|'ar'|null,timezone:string|null,currency:string|null,country:string|null}}
     */
    public function execute(User $user, string $label, array $settings, string $commandId, ?string $ipAddress): array
    {
        return DB::transaction(function () use ($user, $label, $settings, $commandId, $ipAddress): array {
            $account = $this->authority->customerAccountFor($user);
            if ($account === null || ! $this->authority->canCreateProjectForOwnCompany($user, $account->company_id)) {
                return ['status' => 'denied'];
            }
            // Serialize create commands for one customer account so concurrent retries
            // cannot both miss the same idempotency receipt before inserting it.
            DB::table('customer_accounts')->where('id', $account->id)->lockForUpdate()->first();
            DB::table('companies')->where('id', $account->company_id)->lockForUpdate()->first();
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null || $currentAccount->id !== $account->id || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'denied'];
            }
            $account = $currentAccount;
            $role = $this->authority->roleForCompanyAction($user, 'project.create', AppointmentRequirement::None, self::OWNER_ROLES);
            if ($role === null) {
                return ['status' => 'denied'];
            }

            $fingerprint = hash('sha256', json_encode([
                'actorCustomerAccountId' => $account->id,
                'ownerCompanyId' => $account->company_id,
                'label' => $label,
                'settings' => $settings,
            ], JSON_THROW_ON_ERROR));
            $commandKeyHash = hash('sha256', $commandId);
            $prior = DB::table('project_creation_commands')
                ->where('actor_customer_account_id', $account->id)
                ->where('command_key_hash', $commandKeyHash)
                ->lockForUpdate()
                ->first();
            if ($prior !== null) {
                if (! hash_equals((string) $prior->command_fingerprint, $fingerprint)) {
                    return ['status' => 'retry-conflict'];
                }

                return ['status' => 'replayed', ...json_decode((string) $prior->result, true, 512, JSON_THROW_ON_ERROR)];
            }

            $projectId = (string) Str::uuid();
            $now = now();
            $auditSettings = [
                'ui_locale' => $settings['uiLocale'],
                'timezone' => $settings['timezone'],
                'currency' => $settings['currency'],
                'country' => $settings['country'],
            ];
            Project::query()->create([
                'id' => $projectId,
                'label' => $label,
                'owner_company_id' => $account->company_id,
                'creator_customer_user_id' => (int) $user->getAuthIdentifier(),
                'status' => 'draft',
                'record_version' => 1,
                'business_revision' => 1,
                'settings_version' => 1,
                'ui_locale' => $settings['uiLocale'],
                'timezone' => $settings['timezone'],
                'currency' => $settings['currency'],
                'country' => $settings['country'],
                'settings_source_refs' => [],
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $auditId = (string) Str::uuid();
            $result = [
                'projectId' => $projectId,
                'label' => $label,
                'ownerCompanyId' => $account->company_id,
                'creatorCustomerUserId' => (int) $user->getAuthIdentifier(),
                'settings' => $settings,
            ];
            DB::table('project_creation_audits')->insert([
                'id' => $auditId,
                'project_id' => $projectId,
                'actor_customer_account_id' => $account->id,
                'actor_customer_user_id' => (int) $user->getAuthIdentifier(),
                'company_id' => $account->company_id,
                'role_reference' => $role,
                'action' => 'project.created',
                'project_status' => 'draft',
                'settings' => json_encode($auditSettings, JSON_THROW_ON_ERROR),
                'occurred_at' => $now,
            ]);
            $this->grants->issueProjectCreatorGrant($account->id, $role, $projectId, (string) $ipAddress);
            // Spec 369 part 2: the company's team gets its access here by itself.
            \App\Modules\IdentityAccess\Services\TeamAccessSync::later((string) $account->company_id);
            DB::table('project_creation_commands')->insert([
                'id' => (string) Str::uuid(),
                'actor_customer_account_id' => $account->id,
                'command_key_hash' => $commandKeyHash,
                'command_fingerprint' => $fingerprint,
                'project_id' => $projectId,
                'result' => json_encode($result, JSON_THROW_ON_ERROR),
                'created_at' => $now,
            ]);
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $auditId,
                'event_type' => 'project.created',
                'schema_version' => 1,
                'aggregate_type' => 'project',
                'aggregate_id' => $projectId,
                'scope_company_id' => $account->company_id,
                'scope_project_id' => $projectId,
                'payload' => json_encode([
                    'project_id' => $projectId,
                    'label' => $label,
                    'owner_company_id' => $account->company_id,
                    'creator_customer_account_id' => $account->id,
                    'creator_customer_user_id' => (int) $user->getAuthIdentifier(),
                    'project_status' => 'draft',
                    'record_version' => 1,
                    'business_revision' => 1,
                    'settings_version' => 1,
                    'settings' => [
                        'ui_locale' => $settings['uiLocale'],
                        'timezone' => $settings['timezone'],
                        'currency' => $settings['currency'],
                        'country' => $settings['country'],
                        'source_refs' => [],
                    ],
                    'role_reference' => $role,
                    'ip_address' => $ipAddress,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $now,
                'available_at' => $now,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            return ['status' => 'created', ...$result];
        });
    }

    public function __construct(private CurrentCustomerAuthority $authority, private ScopedAccessGrantService $grants) {}
}
