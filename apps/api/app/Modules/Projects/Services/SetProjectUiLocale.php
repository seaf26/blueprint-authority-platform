<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class SetProjectUiLocale
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];

    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:string,settingsVersion?:int,locale?:string|null} */
    public function handle(User $user, string $projectId, int $expectedSettingsVersion, ?string $locale, ?string $ipAddress): array
    {
        return DB::transaction(function () use ($user, $projectId, $expectedSettingsVersion, $locale, $ipAddress): array {
            $project = Project::query()->whereKey($projectId)->lockForUpdate()->first();
            $account = $this->authority->customerAccountFor($user);

            if ($project === null) {
                return ['status' => 'inaccessible'];
            }
            if ($account === null || $account->company_id !== $project->owner_company_id) {
                return ['status' => 'denied'];
            }

            $role = $this->authority->roleForProjectAction(
                $user,
                'project.settings.manage',
                $projectId,
                AppointmentRequirement::None,
                self::OWNER_ROLES,
            );
            if ($role === null) {
                return ['status' => 'denied'];
            }
            if ((int) $project->settings_version !== $expectedSettingsVersion) {
                return ['status' => 'conflict'];
            }

            $beforeLocale = $project->ui_locale;
            if ($beforeLocale === $locale) {
                return ['status' => 'updated', 'settingsVersion' => (int) $project->settings_version, 'locale' => $locale];
            }

            $beforeVersion = (int) $project->settings_version;
            $afterVersion = $beforeVersion + 1;
            $occurredAt = now();
            $project->ui_locale = $locale;
            $project->settings_version = $afterVersion;
            $project->save();

            $eventId = (string) Str::uuid();
            DB::table('project_settings_audits')->insert([
                'id' => $eventId,
                'project_id' => $projectId,
                'actor_customer_account_id' => $account->id,
                'company_id' => $project->owner_company_id,
                'role_reference' => $role,
                'action' => 'project.settings.locale.changed',
                'settings_version_before' => $beforeVersion,
                'settings_version_after' => $afterVersion,
                'locale_before' => $beforeLocale,
                'locale_after' => $locale,
                'occurred_at' => $occurredAt,
            ]);
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(),
                'event_id' => $eventId,
                'event_type' => 'project.settings.locale.changed',
                'schema_version' => 1,
                'aggregate_type' => 'project',
                'aggregate_id' => $projectId,
                'scope_company_id' => $project->owner_company_id,
                'scope_project_id' => $projectId,
                'payload' => json_encode([
                    'project_id' => $projectId,
                    'settings_version_before' => $beforeVersion,
                    'settings_version_after' => $afterVersion,
                    'locale_before' => $beforeLocale,
                    'locale_after' => $locale,
                    'actor_customer_account_id' => $account->id,
                    'role_reference' => $role,
                    'ip_address' => $ipAddress,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $occurredAt,
                'available_at' => $occurredAt,
                'created_at' => $occurredAt,
                'updated_at' => $occurredAt,
            ]);

            return ['status' => 'updated', 'settingsVersion' => $afterVersion, 'locale' => $locale];
        });
    }
}
