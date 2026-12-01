<?php

namespace App\Modules\Site\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\Projects\Models\Project;
use App\Support\Json;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ConfigureProjectSiteQualityAlertRule
{
    private const OWNER_ROLES = ['owner-ceo', 'owner-project-manager'];

    /**
     * @param  list<string>|null  $severityLabels
     * @return array{status:'inaccessible'|'denied'|'invalid'|'conflict'}|array{status:'replayed'|'updated',settings:array<string,mixed>,commandId:string}
     */
    public function handle(User $user, string $projectId, string $commandId, int $expectedVersion, ?array $severityLabels, ?int $alertAboveCount): array
    {
        return DB::transaction(function () use ($user, $projectId, $commandId, $expectedVersion, $severityLabels, $alertAboveCount): array {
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
            if ($expectedVersion < 0 || $expectedVersion > 4_294_967_294
                || ($alertAboveCount !== null && ($alertAboveCount < 0 || $alertAboveCount > 1_000_000))) {
                return ['status' => 'invalid'];
            }

            $labels = self::normalizeLabels($severityLabels);
            if ($severityLabels !== null && $labels === null) {
                return ['status' => 'invalid'];
            }
            if (($labels === null) !== ($alertAboveCount === null)) {
                return ['status' => 'invalid'];
            }
            $fingerprint = hash('sha256', json_encode([$projectId, $expectedVersion, $labels, $alertAboveCount], JSON_THROW_ON_ERROR));
            $command = DB::table('site_quality_alert_rule_commands')->where('command_id', $commandId)->lockForUpdate()->first();
            if ($command !== null) {
                if ($command->project_id !== $projectId || $command->actor_customer_account_id !== $account->id || ! hash_equals($command->command_fingerprint, $fingerprint)) {
                    return ['status' => 'conflict'];
                }
                $settings = self::validatedReplay($command, $projectId, $commandId, $account->id, $expectedVersion, $labels, $alertAboveCount, $role);
                if ($settings === null) {
                    return ['status' => 'conflict'];
                }

                return ['status' => 'replayed', 'settings' => $settings, 'commandId' => $commandId];
            }

            $latest = DB::table('site_quality_alert_rule_versions')->where('project_id', $projectId)->orderByDesc('business_version')->first();
            $currentVersion = $latest === null ? 0 : (int) $latest->business_version;
            if ($currentVersion !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $nextVersion = $currentVersion + 1;
            $configuredAt = now();
            $recordId = (string) Str::uuid();
            DB::table('site_quality_alert_rule_versions')->insert([
                'id' => $recordId, 'project_id' => $projectId, 'business_version' => $nextVersion,
                'critical_severity_labels' => $labels === null ? null : json_encode($labels, JSON_THROW_ON_ERROR),
                'alert_above_count' => $alertAboveCount, 'configured_by_customer_account_id' => $account->id, 'configured_at' => $configuredAt,
            ]);
            $settings = ['businessVersion' => $nextVersion, 'criticalSeverityLabels' => $labels, 'alertAboveCount' => $alertAboveCount];
            $eventId = (string) Str::uuid();
            DB::table('site_audits')->insert([
                'id' => $eventId, 'action' => 'site.quality.alert-rule.configure', 'actor_customer_account_id' => $account->id,
                'company_id' => $project->owner_company_id, 'project_id' => $projectId, 'record_id' => $recordId,
                'metadata' => json_encode(['commandId' => $commandId, 'settingsVersion' => $nextVersion, 'severityLabels' => $labels, 'alertAboveCount' => $alertAboveCount, 'role' => $role], JSON_THROW_ON_ERROR),
                'occurred_at' => $configuredAt, 'created_at' => $configuredAt,
            ]);
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'site.quality.alert-rule.configured', 'schema_version' => 1,
                'aggregate_type' => 'project-site-quality-alert-rule', 'aggregate_id' => $recordId, 'scope_company_id' => $project->owner_company_id,
                'scope_project_id' => $projectId,
                'payload' => json_encode(['projectId' => $projectId, 'settings' => $settings, 'actorCustomerAccountId' => $account->id], JSON_THROW_ON_ERROR),
                'occurred_at' => $configuredAt, 'available_at' => $configuredAt, 'created_at' => $configuredAt, 'updated_at' => $configuredAt,
            ]);
            $result = json_encode($settings, JSON_THROW_ON_ERROR);
            DB::table('site_quality_alert_rule_commands')->insert([
                'command_id' => $commandId, 'project_id' => $projectId, 'actor_customer_account_id' => $account->id,
                'command_fingerprint' => $fingerprint, 'result' => $result, 'created_at' => $configuredAt,
            ]);

            return ['status' => 'updated', 'settings' => $settings, 'commandId' => $commandId];
        });
    }

    /** @param list<string>|null $labels
     * @return list<string>|null
     */
    private static function normalizeLabels(?array $labels): ?array
    {
        if ($labels === null) {
            return null;
        }
        if ($labels === [] || count($labels) > 20) {
            return null;
        }
        $normalized = [];
        foreach ($labels as $label) {
            $label = trim($label);
            if ($label === '' || mb_strlen($label) > 32) {
                return null;
            }
            $key = mb_strtolower($label);
            if (isset($normalized[$key])) {
                return null;
            }
            $normalized[$key] = $label;
        }

        return array_values($normalized);
    }

    /** @param list<string>|null $labels
     * @return array{businessVersion:int,criticalSeverityLabels:list<string>|null,alertAboveCount:int|null}|null
     */
    private static function validatedReplay(object $command, string $projectId, string $commandId, string $accountId, int $expectedVersion, ?array $labels, ?int $alertAboveCount, string $role): ?array
    {
        try {
            $settings = json_decode($command->result, true, flags: JSON_THROW_ON_ERROR);
            $resultKeys = is_array($settings) ? array_keys($settings) : [];
            sort($resultKeys);
            if (! is_array($settings) || $resultKeys !== ['alertAboveCount', 'businessVersion', 'criticalSeverityLabels']
                || ! is_int($settings['businessVersion'] ?? null) || $settings['businessVersion'] !== $expectedVersion + 1
                || ($settings['criticalSeverityLabels'] ?? null) !== $labels
                || ($settings['alertAboveCount'] ?? null) !== $alertAboveCount) {
                return null;
            }

            $version = DB::table('site_quality_alert_rule_versions')
                ->where('project_id', $projectId)
                ->where('business_version', $settings['businessVersion'])
                ->first();
            if ($version === null || $version->configured_by_customer_account_id !== $accountId) {
                return null;
            }
            $storedLabels = null;
            if ($version->critical_severity_labels !== null) {
                $storedLabels = json_decode($version->critical_severity_labels, true, flags: JSON_THROW_ON_ERROR);
                if (! is_array($storedLabels) || ! array_is_list($storedLabels)) {
                    return null;
                }
            }
            if (! Json::sameValue($storedLabels, $labels)
                || ($version->alert_above_count === null ? null : (int) $version->alert_above_count) !== $alertAboveCount) {
                return null;
            }

            $audit = DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')
                ->where('record_id', $version->id)->first();
            if ($audit === null || DB::table('site_audits')->where('action', 'site.quality.alert-rule.configure')->where('record_id', $version->id)->count() !== 1
                || $audit->actor_customer_account_id !== $accountId || $audit->project_id !== $projectId
                || $audit->company_id !== DB::table('projects')->where('id', $projectId)->value('owner_company_id')
                || ! Carbon::parse($audit->occurred_at)->equalTo(Carbon::parse($version->configured_at))) {
                return null;
            }
            $metadata = json_decode($audit->metadata, true, flags: JSON_THROW_ON_ERROR);
            if (! is_array($metadata) || ($metadata['commandId'] ?? null) !== $commandId
                || ($metadata['settingsVersion'] ?? null) !== $settings['businessVersion']
                || ($metadata['severityLabels'] ?? null) !== $labels || ($metadata['alertAboveCount'] ?? null) !== $alertAboveCount
                || ($metadata['role'] ?? null) !== $role) {
                return null;
            }

            $event = DB::table('outbox_messages')->where('event_id', $audit->id)->first();
            if ($event === null || (int) $event->schema_version !== 1 || $event->event_type !== 'site.quality.alert-rule.configured'
                || $event->aggregate_type !== 'project-site-quality-alert-rule' || $event->aggregate_id !== $version->id
                || $event->scope_company_id !== $audit->company_id || $event->scope_project_id !== $projectId
                || ! Carbon::parse($event->occurred_at)->equalTo(Carbon::parse($version->configured_at))) {
                return null;
            }
            $payload = json_decode($event->payload, true, flags: JSON_THROW_ON_ERROR);
            if (! is_array($payload) || ($payload['projectId'] ?? null) !== $projectId
                || ($payload['actorCustomerAccountId'] ?? null) !== $accountId
                || self::canonicalizeJson($payload['settings'] ?? null) !== self::canonicalizeJson($settings)) {
                return null;
            }

            return $settings;
        } catch (\JsonException|\InvalidArgumentException) {
            return null;
        }
    }

    private static function canonicalizeJson(mixed $value): mixed
    {
        if (! is_array($value)) {
            return $value;
        }
        if (! array_is_list($value)) {
            ksort($value);
        }
        foreach ($value as $key => $child) {
            $value[$key] = self::canonicalizeJson($child);
        }

        return $value;
    }

    public function __construct(private CurrentCustomerAuthority $authority) {}
}
