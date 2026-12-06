<?php

namespace App\Modules\Projects\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\PermittedProjectAccess;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\Intl\Currencies;

/**
 * Stitch M1 "Project setup" profile: project type, location, budget envelope, site area and GFA. All optional.
 *
 * Owner decisions 2026-12-06:
 * - the project type comes from a fixed list (TYPES);
 * - anyone who can open the project reads the profile, but only people in the Owner's company see the budget;
 * - it is changed by the same people as the project settings (Owner CEO or Project Manager with
 *   project.settings.manage), against the version they read, and every change is kept for the activity log.
 */
final readonly class ProjectProfile
{
    public const TYPES = ['residential', 'commercial', 'mixed-use', 'hospitality', 'healthcare', 'education', 'industrial', 'infrastructure', 'other'];

    public const LOCATION_MAX = 200;

    public const MAX_BUDGET_MINOR = 1_000_000_000_000_000;

    public const MAX_AREA_M2 = 100_000_000;

    private const EDITOR_ROLES = ['owner-ceo', 'owner-project-manager'];

    private const FIELDS = ['project_type', 'location', 'budget_minor', 'budget_currency', 'site_area_m2', 'gfa_m2'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private PermittedProjectAccess $projectAccess,
    ) {}

    /** @return array{status:'available',profile:array<string,mixed>}|array{status:'not-found'} */
    public function read(User $user, string $projectId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        // Same rule as opening the project: the Owner's company by its project grants, the appointed design
        // consultant through the Design phase.
        if ($account === null || $project === null
            || (! $this->projectAccess->allows($user, $project, []) && ! $this->projectAccess->allows($user, $project, ['phase' => 'Design']))) {
            return ['status' => 'not-found'];
        }
        $row = DB::table('projects')->where('id', $projectId)->first(['profile_version', ...self::FIELDS]);
        if ($row === null) {
            return ['status' => 'not-found'];
        }
        $isOwner = $account->company_id === $project->ownerCompanyId;

        return ['status' => 'available', 'profile' => $this->present($projectId, $row, $isOwner, $isOwner && $this->editorRole($user, $projectId) !== null)];
    }

    /**
     * @param  array{project_type:string|null,location:string|null,budget:array{amount_minor:int,currency:string}|null,site_area_m2:float|int|null,gfa_m2:float|int|null}  $input
     * @return array{status:'updated',profile:array<string,mixed>}|array{status:'not-found'|'denied'|'conflict'}
     */
    public function update(User $user, string $projectId, int $expectedVersion, array $input, ?string $ipAddress): array
    {
        return DB::transaction(function () use ($user, $projectId, $expectedVersion, $input, $ipAddress): array {
            $account = $this->authority->customerAccountFor($user);
            $row = DB::table('projects')->where('id', $projectId)->lockForUpdate()->first(['id', 'owner_company_id', 'profile_version', ...self::FIELDS]);
            if ($account === null || $row === null) {
                return ['status' => 'not-found'];
            }
            if ($account->company_id !== $row->owner_company_id) {
                return ['status' => 'denied'];
            }
            $role = $this->editorRole($user, $projectId);
            if ($role === null) {
                return ['status' => 'denied'];
            }
            if ((int) $row->profile_version !== $expectedVersion) {
                return ['status' => 'conflict'];
            }

            $before = $this->values($row);
            $after = [
                'project_type' => $input['project_type'],
                'location' => $input['location'],
                'budget_minor' => $input['budget']['amount_minor'] ?? null,
                'budget_currency' => $input['budget']['currency'] ?? null,
                'site_area_m2' => self::area($input['site_area_m2']),
                'gfa_m2' => self::area($input['gfa_m2']),
            ];
            if ($before === $after) {
                return ['status' => 'updated', 'profile' => $this->present($projectId, $row, true, true)];
            }

            $version = (int) $row->profile_version;
            $at = now();
            DB::table('projects')->where('id', $projectId)->update([...$after, 'profile_version' => $version + 1, 'updated_at' => $at]);
            $eventId = (string) Str::uuid();
            DB::table('project_profile_audits')->insert([
                'id' => $eventId, 'project_id' => $projectId, 'actor_customer_account_id' => $account->id, 'company_id' => $row->owner_company_id,
                'role_reference' => $role, 'action' => 'project.profile.changed',
                'profile_version_before' => $version, 'profile_version_after' => $version + 1,
                'before' => json_encode($before, JSON_THROW_ON_ERROR), 'after' => json_encode($after, JSON_THROW_ON_ERROR), 'occurred_at' => $at,
            ]);
            // The event carries no budget: outbox consumers may serve other companies.
            DB::table('outbox_messages')->insert([
                'id' => (string) Str::uuid(), 'event_id' => $eventId, 'event_type' => 'project.profile.changed', 'schema_version' => 1,
                'aggregate_type' => 'project', 'aggregate_id' => $projectId, 'scope_company_id' => $row->owner_company_id, 'scope_project_id' => $projectId,
                'payload' => json_encode([
                    'project_id' => $projectId, 'profile_version_before' => $version, 'profile_version_after' => $version + 1,
                    'changed_fields' => array_values(array_filter(self::FIELDS, static fn (string $field): bool => $before[$field] !== $after[$field])),
                    'actor_customer_account_id' => $account->id, 'role_reference' => $role, 'ip_address' => $ipAddress,
                ], JSON_THROW_ON_ERROR),
                'occurred_at' => $at, 'available_at' => $at, 'created_at' => $at, 'updated_at' => $at,
            ]);

            $updated = DB::table('projects')->where('id', $projectId)->first(['profile_version', ...self::FIELDS]);

            return ['status' => 'updated', 'profile' => $this->present($projectId, $updated, true, true)];
        });
    }

    public static function validLocation(mixed $value): bool
    {
        return $value === null || (is_string($value) && trim($value) === $value && $value !== '' && mb_strlen($value) <= self::LOCATION_MAX);
    }

    public static function validArea(mixed $value): bool
    {
        if ($value === null) {
            return true;
        }
        if (! is_int($value) && ! is_float($value)) {
            return false;
        }

        return $value > 0 && $value <= self::MAX_AREA_M2 && abs($value * 100 - round($value * 100)) < 1e-6;
    }

    public static function validBudget(mixed $value): bool
    {
        if ($value === null) {
            return true;
        }

        return is_array($value) && array_keys($value) === ['amount_minor', 'currency']
            && is_int($value['amount_minor']) && $value['amount_minor'] >= 0 && $value['amount_minor'] <= self::MAX_BUDGET_MINOR
            && is_string($value['currency']) && preg_match('/^[A-Z]{3}$/', $value['currency']) === 1 && Currencies::exists($value['currency']);
    }

    private function editorRole(User $user, string $projectId): ?string
    {
        return $this->authority->roleForProjectAction($user, 'project.settings.manage', $projectId, AppointmentRequirement::None, self::EDITOR_ROLES);
    }

    /** Areas are kept with two decimals; the same string form is used before and after so unchanged saves are no-ops. */
    private static function area(float|int|null $value): ?string
    {
        return $value === null ? null : number_format((float) $value, 2, '.', '');
    }

    /** @return array<string,mixed> */
    private function values(object $row): array
    {
        return [
            'project_type' => $row->project_type,
            'location' => $row->location,
            'budget_minor' => $row->budget_minor === null ? null : (int) $row->budget_minor,
            'budget_currency' => $row->budget_currency,
            'site_area_m2' => $row->site_area_m2 === null ? null : number_format((float) $row->site_area_m2, 2, '.', ''),
            'gfa_m2' => $row->gfa_m2 === null ? null : number_format((float) $row->gfa_m2, 2, '.', ''),
        ];
    }

    /** @return array<string,mixed> */
    private function present(string $projectId, object $row, bool $budgetVisible, bool $canEdit): array
    {
        $values = $this->values($row);

        return [
            'project_id' => $projectId,
            'profile_version' => (int) $row->profile_version,
            'project_type' => $values['project_type'],
            'location' => $values['location'],
            'budget_visible' => $budgetVisible,
            'budget' => $budgetVisible && $values['budget_minor'] !== null
                ? ['amount_minor' => $values['budget_minor'], 'currency' => $values['budget_currency']]
                : null,
            'site_area_m2' => $values['site_area_m2'] === null ? null : (float) $values['site_area_m2'],
            'gfa_m2' => $values['gfa_m2'] === null ? null : (float) $values['gfa_m2'],
            'can_edit' => $canEdit,
        ];
    }
}
