<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use DateTimeZone;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Intl\Countries;
use Symfony\Component\Intl\Currencies;

final readonly class SetProjectRegionalSettings
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];


    public function __construct(private CurrentCustomerAuthority $authority) {}

    /** @return array{status:string,settingsVersion?:int,timezone?:string|null,currency?:string|null,country?:string|null} */
    public function handle(User $user, string $projectId, int $expectedSettingsVersion, ?string $timezone, ?string $currency, ?string $country, ?string $ipAddress): array
    {
        return DB::transaction(function () use ($user, $projectId, $expectedSettingsVersion, $timezone, $currency, $country, $ipAddress): array {
            $project = Project::query()->whereKey($projectId)->lockForUpdate()->first();
            $account = $this->authority->customerAccountFor($user);
            if ($project === null) {
                return ['status' => 'inaccessible'];
            }
            if ($account === null || $account->company_id !== $project->owner_company_id) {
                return ['status' => 'denied'];
            }
            $role = $this->authority->roleForProjectAction($user, 'project.settings.manage', $projectId, AppointmentRequirement::None, self::OWNER_ROLES);
            if ($role === null) {
                return ['status' => 'denied'];
            }
            if ((int) $project->settings_version !== $expectedSettingsVersion) {
                return ['status' => 'conflict'];
            }
            if ($project->timezone === $timezone && $project->currency === $currency && $project->country === $country) {
                return ['status' => 'updated', 'settingsVersion' => (int) $project->settings_version, 'timezone' => $timezone, 'currency' => $currency, 'country' => $country];
            }

            $beforeVersion = (int) $project->settings_version;
            $beforeTimezone = $project->timezone;
            $beforeCurrency = $project->currency;
            $beforeCountry = $project->country;
            $occurredAt = now();
            $project->timezone = $timezone;
            $project->currency = $currency;
            $project->country = $country;
            $project->settings_version = $beforeVersion + 1;
            $project->save();
            $eventId = (string) Str::uuid();
            DB::table('project_settings_audits')->insert(['id' => $eventId, 'project_id' => $projectId, 'actor_customer_account_id' => $account->id, 'company_id' => $project->owner_company_id, 'role_reference' => $role, 'action' => 'project.settings.regional.changed', 'settings_version_before' => $beforeVersion, 'settings_version_after' => $beforeVersion + 1, 'locale_before' => $project->ui_locale, 'locale_after' => $project->ui_locale, 'timezone_before' => $beforeTimezone, 'timezone_after' => $timezone, 'currency_before' => $beforeCurrency, 'currency_after' => $currency, 'country_before' => $beforeCountry, 'country_after' => $country, 'occurred_at' => $occurredAt]);
            DB::table('outbox_messages')->insert(['id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'project.settings.regional.changed', 'schema_version' => 1, 'aggregate_type' => 'project', 'aggregate_id' => $projectId, 'scope_company_id' => $project->owner_company_id, 'scope_project_id' => $projectId, 'payload' => json_encode(['project_id' => $projectId, 'settings_version_before' => $beforeVersion, 'settings_version_after' => $beforeVersion + 1, 'timezone_before' => $beforeTimezone, 'timezone_after' => $timezone, 'currency_before' => $beforeCurrency, 'currency_after' => $currency, 'country_before' => $beforeCountry, 'country_after' => $country, 'actor_customer_account_id' => $account->id, 'role_reference' => $role, 'ip_address' => $ipAddress], JSON_THROW_ON_ERROR), 'occurred_at' => $occurredAt, 'available_at' => $occurredAt, 'created_at' => $occurredAt, 'updated_at' => $occurredAt]);

            return ['status' => 'updated', 'settingsVersion' => $beforeVersion + 1, 'timezone' => $timezone, 'currency' => $currency, 'country' => $country];
        });
    }

    public static function validTimezone(?string $timezone): bool
    {
        return $timezone === null || in_array($timezone, DateTimeZone::listIdentifiers(), true);
    }

    public static function validCurrency(?string $currency): bool
    {
        return $currency === null || (preg_match('/^[A-Z]{3}$/', $currency) === 1 && Currencies::exists($currency));
    }

    public static function validCountry(?string $country): bool
    {
        return $country === null || (preg_match('/^[A-Z]{2}$/', $country) === 1 && Countries::exists($country));
    }
}
