<?php

namespace App\Modules\Tender\Access;

use App\Models\User;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\CreateCompany;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CompanyInvitations;
use App\Modules\IdentityAccess\Services\CompanyService;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use Carbon\CarbonImmutable;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * Spec 360 part 1: public or invite-only tenders. Only the person who may publish tenders on the project (the owner
 * procurement manager) sets the choice and invites companies. Invite-only tenders are seen, and may be registered for,
 * only by invited contractor companies. More companies may be invited until prequalification closes; none are removed.
 *
 * Part 2 (owner decision 2026-12-18: email with password): the owner may also type the email and company name of a
 * contractor that is not on the platform. The platform creates the contractor company and its first account (company
 * administrator, password to be changed at first sign-in), gives it the contractor tender roles on this tender, invites
 * it, and emails the sign-in details with the owner's message after the transaction commits. A typed email that
 * already belongs to a contractor company invites that company and emails it without sign-in details.
 */
final readonly class TenderAccess
{
    public const PUBLIC = 'public';

    public const INVITED = 'invited';

    private const PUBLISHER_ROLE = 'owner-procurement-manager';

    private const MAX_COMPANIES = 100;

    private const MAX_MESSAGE = 2000;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
    ) {}

    /** Limits a tender_packages query (aliased `package`) to tenders the company may see. */
    public static function visibleTo(Builder $query, string $companyId): Builder
    {
        return $query->where(function (Builder $visible) use ($companyId): void {
            $visible->whereNotExists(function (Builder $settings): void {
                $settings->selectRaw('1')->from('tender_access_settings as access')
                    ->whereColumn('access.tender_package_id', 'package.id')->where('access.visibility', self::INVITED);
            })->orWhereExists(function (Builder $invited) use ($companyId): void {
                $invited->selectRaw('1')->from('tender_invitations as invitation')
                    ->whereColumn('invitation.tender_package_id', 'package.id')->where('invitation.company_id', $companyId);
            });
        });
    }

    public static function companyMaySee(string $tenderId, string $companyId): bool
    {
        return self::visibleTo(DB::table('tender_packages as package')->where('package.id', $tenderId), $companyId)->exists();
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'} */
    public function contractorCompanies(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null || array_intersect(['Owner', 'Client'], $account->company->company_types) === []) {
            return ['status' => 'inaccessible'];
        }
        $items = DB::table('companies')->where('status', 'active')->where('company_types', 'like', '%"Contractor"%')
            ->where('id', '!=', $account->company_id)->orderBy('label')->limit(500)->get(['id', 'label'])
            ->map(static fn (object $row): array => ['companyId' => (string) $row->id, 'label' => (string) $row->label])->all();

        return ['status' => 'ready', 'result' => ['items' => $items]];
    }

    /**
     * Saves the choice for the publish command that follows. The same command id saved again replaces the choice until
     * the tender is published with it.
     *
     * @param  list<mixed>  $companyIds
     * @return array{status:'saved',result:array<string,mixed>}|array{status:'inaccessible'|'invalid'|'conflict'}
     */
    public function saveIntent(User $user, string $projectId, string $commandId, string $visibility, array $companyIds, array $invitees = [], ?string $message = null): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }
        $ids = $this->validCompanyIds($companyIds, $actor['companyId']);
        $outside = self::validInvitees($invitees, $actor['companyId']);
        if (is_string($outside)) {
            return ['status' => $outside];
        }
        $message = self::validMessage($message);
        if (! in_array($visibility, [self::PUBLIC, self::INVITED], true) || $ids === null || $outside === null || $message === false
            || count($ids) + count($outside) > self::MAX_COMPANIES
            || ($visibility === self::INVITED && $ids === [] && $outside === [])
            || ($visibility === self::PUBLIC && ($ids !== [] || $outside !== [] || $message !== null))) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($actor, $projectId, $commandId, $visibility, $ids, $outside, $message): array {
            $now = now();
            $existing = DB::table('tender_access_intents')->where('command_id', $commandId)->lockForUpdate()->first();
            if ($existing !== null) {
                if ($existing->project_id !== $projectId || $existing->created_by_account_id !== $actor['accountId'] || $existing->tender_package_id !== null) {
                    return ['status' => 'conflict'];
                }
                DB::table('tender_access_intents')->where('id', $existing->id)->update([
                    'visibility' => $visibility, 'company_ids' => json_encode($ids, JSON_THROW_ON_ERROR),
                    'outside_invitees' => json_encode($outside, JSON_THROW_ON_ERROR), 'message' => $message, 'updated_at' => $now,
                ]);
            } else {
                DB::table('tender_access_intents')->insert([
                    'id' => (string) Str::uuid(), 'project_id' => $projectId, 'owner_company_id' => $actor['companyId'],
                    'command_id' => $commandId, 'visibility' => $visibility, 'company_ids' => json_encode($ids, JSON_THROW_ON_ERROR),
                    'outside_invitees' => json_encode($outside, JSON_THROW_ON_ERROR), 'message' => $message,
                    'created_by_account_id' => $actor['accountId'], 'created_at' => $now, 'updated_at' => $now,
                ]);
            }

            return ['status' => 'saved', 'result' => ['visibility' => $visibility, 'companyCount' => count($ids) + count($outside)]];
        });
    }

    /** Called inside the publish transaction, right after the package row is written. */
    public static function applyIntent(string $projectId, string $ownerCompanyId, string $actorAccountId, string $commandId, string $packageId): void
    {
        $intent = DB::table('tender_access_intents')->where('command_id', $commandId)->where('project_id', $projectId)
            ->where('owner_company_id', $ownerCompanyId)->where('created_by_account_id', $actorAccountId)
            ->whereNull('tender_package_id')->lockForUpdate()->first();
        if ($intent === null) {
            return;
        }
        $now = now();
        DB::table('tender_access_intents')->where('id', $intent->id)->update(['tender_package_id' => $packageId, 'updated_at' => $now]);
        if ($intent->visibility !== self::INVITED) {
            return;
        }
        DB::table('tender_access_settings')->insert([
            'tender_package_id' => $packageId, 'visibility' => self::INVITED, 'set_by_account_id' => $actorAccountId,
            'created_at' => $now, 'updated_at' => $now,
        ]);
        $ids = json_decode((string) $intent->company_ids, true, 512, JSON_THROW_ON_ERROR);
        self::insertInvitations($packageId, is_array($ids) ? $ids : [], $actorAccountId);
        $outside = $intent->outside_invitees === null ? [] : json_decode((string) $intent->outside_invitees, true, 512, JSON_THROW_ON_ERROR);
        if (is_array($outside) && $outside !== []) {
            self::inviteOutside($packageId, $projectId, $ownerCompanyId, $outside, $intent->message === null ? null : (string) $intent->message, $actorAccountId);
        }
    }

    /** @return array{status:'ready',result:array<string,mixed>}|array{status:'inaccessible'} */
    public function read(User $user, string $projectId, string $tenderId): array
    {
        $actor = $this->actor($user, $projectId);
        $tender = $actor === null ? null : $this->tender($projectId, $tenderId);
        if ($tender === null) {
            return ['status' => 'inaccessible'];
        }

        return ['status' => 'ready', 'result' => $this->present($tenderId, $tender)];
    }

    /**
     * @param  list<mixed>  $companyIds
     * @return array{status:'saved',result:array<string,mixed>}|array{status:'inaccessible'|'invalid'|'blocked'}
     */
    public function invite(User $user, string $projectId, string $tenderId, array $companyIds, array $invitees = [], ?string $message = null): array
    {
        $actor = $this->actor($user, $projectId);
        if ($actor === null) {
            return ['status' => 'inaccessible'];
        }
        $ids = $this->validCompanyIds($companyIds, $actor['companyId']);
        $outside = self::validInvitees($invitees, $actor['companyId']);
        if (is_string($outside)) {
            return ['status' => $outside];
        }
        $message = self::validMessage($message);
        if ($ids === null || $outside === null || $message === false || ($ids === [] && $outside === [])
            || count($ids) + count($outside) > self::MAX_COMPANIES) {
            return ['status' => 'invalid'];
        }

        return DB::transaction(function () use ($actor, $projectId, $tenderId, $ids, $outside, $message): array {
            $tender = $this->tender($projectId, $tenderId, true);
            if ($tender === null) {
                return ['status' => 'inaccessible'];
            }
            if ($tender['visibility'] !== self::INVITED || ! $tender['canInvite']) {
                return ['status' => 'blocked'];
            }
            self::insertInvitations($tenderId, $ids, $actor['accountId']);
            if ($outside !== []) {
                self::inviteOutside($tenderId, $projectId, $actor['companyId'], $outside, $message, $actor['accountId']);
            }

            return ['status' => 'saved', 'result' => $this->present($tenderId, $this->tender($projectId, $tenderId) ?? $tender)];
        });
    }

    /** @param  list<mixed>  $companyIds */
    private static function insertInvitations(string $packageId, array $companyIds, string $actorAccountId): void
    {
        $already = DB::table('tender_invitations')->where('tender_package_id', $packageId)->pluck('company_id')->map(static fn ($id): string => (string) $id)->all();
        $now = now();
        foreach (array_unique(array_map('strval', $companyIds)) as $companyId) {
            if (in_array($companyId, $already, true)) {
                continue;
            }
            DB::table('tender_invitations')->insert([
                'id' => (string) Str::uuid(), 'tender_package_id' => $packageId, 'company_id' => $companyId,
                'invited_by_account_id' => $actorAccountId, 'invited_at' => $now,
            ]);
        }
    }

    /**
     * Creates (or finds) the contractor company for each typed email, invites it and queues its email.
     *
     * @param  list<array{email:string,companyName:string}>  $invitees
     */
    private static function inviteOutside(string $packageId, string $projectId, string $ownerCompanyId, array $invitees, ?string $message, string $actorAccountId): void
    {
        $tender = DB::table('tender_packages as package')
            ->join('companies as owner', 'owner.id', '=', 'package.owner_company_id')
            ->leftJoin('projects as project', 'project.id', '=', 'package.project_id')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->where('package.id', $packageId)
            ->first(['package.package_number', 'owner.label as owner_label', 'project.label as project_label', 'configuration.initial_deadline']);
        $signInUrl = rtrim((string) config('identity_access.onboarding.web_url'), '/').'/auth/v2/login';
        $closes = $tender?->initial_deadline === null ? null : CarbonImmutable::parse((string) $tender->initial_deadline, 'UTC')->format('Y-m-d H:i');
        $now = now();
        foreach ($invitees as $invitee) {
            $email = CompanyInvitations::normalizeEmail((string) $invitee['email']);
            $companyName = trim((string) $invitee['companyName']);
            $password = null;
            $created = false;
            $companyId = self::contractorCompanyOf($email, $ownerCompanyId);
            if ($companyId === null) {
                if (DB::table('users')->whereRaw('LOWER(email) = ?', [$email])->exists()) {
                    continue; // Taken by a person who is not a contractor (checked before; a race only skips this one).
                }
                $company = app(CompanyService::class)->create(new CreateCompany((string) Str::uuid(), $companyName, ['Contractor']));
                $companyId = (string) $company->id;
                // Spec 362: the new company fills in its own details after its first sign-in.
                DB::table('companies')->where('id', $companyId)->update(['profile_setup_required' => true]);
                $password = self::temporaryPassword();
                $person = new User(['name' => $companyName, 'email' => $email, 'password' => $password]);
                $person->forceFill(['email_verified_at' => $now, 'must_change_password' => true])->save();
                $account = CustomerAccount::query()->create([
                    'id' => (string) Str::uuid(), 'company_id' => $companyId, 'label' => $companyName, 'status' => 'active',
                    'record_version' => 1,
                    'company_capabilities' => [OnboardingAdministration::COMPANY_ADMINISTRATOR, OnboardingAdministration::BILLING_ADMINISTRATOR],
                ]);
                CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $person->id]);
                app(ScopedAccessGrantService::class)->issueTenderInvitationGrants((string) $account->id, $projectId, $packageId, $actorAccountId, request()->ip() ?? '127.0.0.1');
                app(CompanyInvitations::class)->audit('company.created-by-tender-invitation', $actorAccountId, $companyId, null, [
                    'email' => $email, 'tender_package_id' => $packageId,
                ]);
                $created = true;
            }
            if (DB::table('tender_invitations')->where('tender_package_id', $packageId)->where('company_id', $companyId)->exists()) {
                continue;
            }
            DB::table('tender_invitations')->insert([
                'id' => (string) Str::uuid(), 'tender_package_id' => $packageId, 'company_id' => $companyId,
                'invited_by_account_id' => $actorAccountId, 'invited_at' => $now, 'invited_email' => $email, 'account_created' => $created,
            ]);
            $label = (string) (DB::table('companies')->where('id', $companyId)->value('label') ?? $companyName);
            $mail = new TenderInvitationMail(
                (string) ($tender->owner_label ?? ''), (string) ($tender->project_label ?? ''), (string) ($tender->package_number ?? ''),
                $label, $email, $password, $message, $signInUrl, $closes,
            );
            DB::afterCommit(static function () use ($email, $mail): void {
                Mail::to($email)->queue($mail);
            });
        }
    }

    /** The active contractor company whose person uses this email, or null. */
    private static function contractorCompanyOf(string $email, string $ownerCompanyId): ?string
    {
        $companyId = DB::table('users')
            ->join('customer_account_login_identities as identity', 'identity.user_id', '=', 'users.id')
            ->join('customer_accounts as account', 'account.id', '=', 'identity.customer_account_id')
            ->join('companies', 'companies.id', '=', 'account.company_id')
            ->whereRaw('LOWER(users.email) = ?', [$email])->where('companies.status', 'active')
            ->where('companies.company_types', 'like', '%"Contractor"%')->where('companies.id', '!=', $ownerCompanyId)
            ->value('companies.id');

        return is_string($companyId) ? $companyId : null;
    }

    /**
     * @param  list<mixed>  $invitees
     * @return list<array{email:string,companyName:string}>|'email-in-use'|null
     */
    private static function validInvitees(array $invitees, string $ownerCompanyId): array|string|null
    {
        if (! array_is_list($invitees) || count($invitees) > self::MAX_COMPANIES) {
            return null;
        }
        $valid = [];
        foreach ($invitees as $invitee) {
            if (! is_array($invitee)) {
                return null;
            }
            $keys = array_keys($invitee);
            sort($keys);
            if ($keys !== ['companyName', 'email'] || ! is_string($invitee['email']) || ! is_string($invitee['companyName'])) {
                return null;
            }
            $email = CompanyInvitations::normalizeEmail($invitee['email']);
            $name = trim($invitee['companyName']);
            if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || mb_strlen($email) > 255 || mb_strlen($name) < 2 || mb_strlen($name) > 255
                || isset($valid[$email])) {
                return null;
            }
            if (DB::table('users')->whereRaw('LOWER(email) = ?', [$email])->exists() && self::contractorCompanyOf($email, $ownerCompanyId) === null) {
                return 'email-in-use';
            }
            $valid[$email] = ['email' => $email, 'companyName' => $name];
        }

        return array_values($valid);
    }

    private static function validMessage(?string $message): string|false|null
    {
        if ($message === null || trim($message) === '') {
            return null;
        }

        return mb_strlen($message) > self::MAX_MESSAGE ? false : trim($message);
    }

    /** 16 characters with upper and lower letters and digits, no look-alike characters. */
    private static function temporaryPassword(): string
    {
        $sets = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789'];
        $all = implode('', $sets);
        $chars = [];
        foreach ($sets as $set) {
            $chars[] = $set[random_int(0, strlen($set) - 1)];
        }
        while (count($chars) < 16) {
            $chars[] = $all[random_int(0, strlen($all) - 1)];
        }
        for ($i = count($chars) - 1; $i > 0; $i--) {
            $j = random_int(0, $i);
            [$chars[$i], $chars[$j]] = [$chars[$j], $chars[$i]];
        }

        return implode('', $chars);
    }

    /** @return array{visibility:string,canInvite:bool,prequalificationClosesAt:?string}|null */
    private function tender(string $projectId, string $tenderId, bool $lock = false): ?array
    {
        $query = DB::table('tender_packages as package')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'package.id')
            ->leftJoin('tender_access_settings as access', 'access.tender_package_id', '=', 'package.id')
            ->where('package.id', $tenderId)->where('package.project_id', $projectId);
        if ($lock) {
            $query->lockForUpdate();
        }
        $row = $query->first(['package.state', 'configuration.initial_deadline', 'access.visibility']);
        if ($row === null) {
            return null;
        }
        $closes = $row->initial_deadline === null ? null : CarbonImmutable::parse((string) $row->initial_deadline, 'UTC');

        return [
            'visibility' => $row->visibility === self::INVITED ? self::INVITED : self::PUBLIC,
            'canInvite' => $row->state === 'published' && $closes !== null && $closes->isFuture(),
            'prequalificationClosesAt' => $closes?->toIso8601String(),
        ];
    }

    /** @param  array{visibility:string,canInvite:bool,prequalificationClosesAt:?string}  $tender
     * @return array<string,mixed>
     */
    private function present(string $tenderId, array $tender): array
    {
        $invitations = DB::table('tender_invitations as invitation')
            ->join('companies', 'companies.id', '=', 'invitation.company_id')
            ->leftJoin('customer_accounts as account', 'account.id', '=', 'invitation.invited_by_account_id')
            ->leftJoin('tender_registrations as registration', function ($join): void {
                $join->on('registration.tender_package_id', '=', 'invitation.tender_package_id')
                    ->on('registration.company_id', '=', 'invitation.company_id');
            })
            ->where('invitation.tender_package_id', $tenderId)->orderBy('invitation.invited_at')->orderBy('companies.label')
            ->get(['invitation.company_id', 'companies.label', 'invitation.invited_at', 'account.label as invited_by', 'registration.id as registration_id',
                'invitation.invited_email', 'invitation.account_created'])
            ->map(static fn (object $row): array => [
                'companyId' => (string) $row->company_id,
                'label' => (string) $row->label,
                'invitedAt' => CarbonImmutable::parse((string) $row->invited_at, 'UTC')->toIso8601String(),
                'invitedBy' => $row->invited_by === null ? null : (string) $row->invited_by,
                'registered' => $row->registration_id !== null,
                'email' => $row->invited_email === null ? null : (string) $row->invited_email,
                'accountCreated' => (bool) $row->account_created,
            ])->all();

        return $tender + ['invitations' => $invitations];
    }

    /**
     * @param  list<mixed>  $companyIds
     * @return list<string>|null
     */
    private function validCompanyIds(array $companyIds, string $ownCompanyId): ?array
    {
        if (count($companyIds) > self::MAX_COMPANIES) {
            return null;
        }
        $ids = [];
        foreach ($companyIds as $id) {
            if (! is_string($id) || ! Str::isUuid($id) || $id === $ownCompanyId) {
                return null;
            }
            $ids[$id] = true;
        }
        $ids = array_keys($ids);
        if ($ids === []) {
            return [];
        }
        $found = DB::table('companies')->whereIn('id', $ids)->where('status', 'active')
            ->where('company_types', 'like', '%"Contractor"%')->count();

        return $found === count($ids) ? $ids : null;
    }

    /** @return array{accountId:string,companyId:string}|null */
    private function actor(User $user, string $projectId): ?array
    {
        $account = $this->authority->customerAccountFor($user);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || $account->company_id !== $project->ownerCompanyId) {
            return null;
        }
        $role = $this->authority->roleForProjectAction(
            $user,
            'tender.publish',
            $projectId,
            AppointmentRequirement::None,
            [self::PUBLISHER_ROLE],
            phase: 'Tender',
        );

        return $role === self::PUBLISHER_ROLE ? ['accountId' => (string) $account->id, 'companyId' => (string) $account->company_id] : null;
    }
}
