<?php

namespace App\Modules\CompanyPeople;

use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Who a signed-in person is to their own company's staff records (spec 368). Everything is about the reader's own
 * company. Only the HR Officer role opens records; being an administrator or a director does not.
 */
final readonly class CompanyPeopleAccess
{
    public const ROLE = 'hr-officer';

    public const PERMISSION = 'hr.people.manage';

    /** Spec 371: who takes the roll call on site, and who of them closes the day. */
    public const ROLL_CALL_ROLES = ['contractor-site-engineer', 'contractor-site-manager', 'execution-site-engineer', 'execution-resident-engineer'];

    public const CLOSING_ROLES = ['contractor-site-manager', 'execution-resident-engineer'];

    /** Dates on papers are read by the date in Egypt, whatever the time zone of the server. */
    public const TIME_ZONE = 'Africa/Cairo';

    public function __construct(private CurrentCustomerAuthority $authority, private OnboardingAdministration $administration) {}

    /** @return array{accountId:string,companyId:string,enabled:bool,settingsVersion:int,canSwitch:bool,canManage:bool,personId:?string}|null */
    public function member(User $user): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || array_intersect(['Owner', 'Consultant', 'Contractor'], $account->company->company_types ?? []) === []) {
            return null;
        }
        $accountId = (string) $account->id;
        $companyId = (string) $account->company_id;
        $settings = DB::table('company_hr_settings')->where('company_id', $companyId)->first();
        $enabled = $settings !== null && (bool) $settings->enabled;

        return [
            'accountId' => $accountId,
            'companyId' => $companyId,
            'enabled' => $enabled,
            'settingsVersion' => $settings === null ? 0 : (int) $settings->record_version,
            'canSwitch' => $this->administration->companyAdministrator($user) !== null,
            'canManage' => $enabled && $this->isHrOfficer($accountId, $companyId),
            'personId' => $enabled
                ? $this->text(DB::table('company_people')->where('company_id', $companyId)->where('customer_account_id', $accountId)->value('id'))
                : null,
        ];
    }

    public function isHrOfficer(string $accountId, string $companyId): bool
    {
        $now = now();

        return DB::table('scoped_access_grants')->where('customer_account_id', $accountId)->where('company_id', $companyId)
            ->where('scope_kind', 'company')->where('scope_company_id', $companyId)
            ->where('role_id', self::ROLE)->whereJsonContains('permission_ids', self::PERMISSION)
            ->where('status', 'active')->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)->exists();
    }

    /**
     * Projects of this company where the person is the Site Manager now.
     *
     * @return list<string>
     */
    public function siteManagerProjects(string $accountId, string $companyId): array
    {
        return $this->roleProjects($accountId, $companyId, ['contractor-site-manager']);
    }

    /**
     * Projects where the person holds one of these roles for this company now.
     *
     * @param  list<string>  $roles
     * @return list<string>
     */
    public function roleProjects(string $accountId, string $companyId, array $roles): array
    {
        $now = now();

        return DB::table('scoped_access_grants')->where('customer_account_id', $accountId)->where('company_id', $companyId)
            ->whereIn('role_id', $roles)->whereNotNull('scope_project_id')
            ->where('status', 'active')->whereNull('revoked_at')
            ->where('effective_from', '<=', $now)->where('effective_until', '>', $now)
            ->distinct()->pluck('scope_project_id')->map(static fn (mixed $id): string => (string) $id)->values()->all();
    }

    public function today(): CarbonImmutable
    {
        return CarbonImmutable::now(self::TIME_ZONE)->startOfDay();
    }

    /** The first moment after a day in Egypt, in UTC. */
    public function startOfNextDay(string $day): string
    {
        return CarbonImmutable::parse($day, self::TIME_ZONE)->startOfDay()->addDay()->utc()->toDateTimeString();
    }

    /**
     * Adds one line to the append-only history. Details are names of fields or a paper kind, never a value.
     *
     * @param  array{accountId:string,companyId:string}  $member
     * @param  array<string,mixed>|null  $details
     */
    public function record(array $member, string $action, ?string $personId, ?string $paperId = null, ?array $details = null): void
    {
        DB::table('company_people_history')->insert([
            'company_id' => $member['companyId'], 'person_id' => $personId, 'paper_id' => $paperId,
            'action' => $action, 'details' => $details === null ? null : json_encode($details, JSON_THROW_ON_ERROR),
            'actor_account_id' => $member['accountId'], 'occurred_at' => now()->format('Y-m-d H:i:s.u'),
        ]);
    }

    private function text(mixed $value): ?string
    {
        return $value === null ? null : (string) $value;
    }
}
