<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Mail\TwoStepCodeMail;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * Spec 349: the emailed second sign-in step. Passwords are checked here; a person who needs two-step gets a code and
 * can only finish signing in (the API's password grant asks {@see self::takeVerified}) after entering it.
 *
 * Needed when the person turned it on, their company requires it, or they belong to the Platform company.
 */
final class TwoStepSignIn
{
    private static ?string $placeholderHash = null;

    public const CODE_MINUTES = 10;

    public const MAX_TRIES = 5;

    public const RESEND_SECONDS = 60;

    public const MAX_PER_HOUR = 5;

    /** A verified challenge is good for the sign-in that follows straight away. */
    public const VERIFIED_SECONDS = 120;

    /** @return list<array{id: string, platform: bool, required: bool}> */
    private function companies(User $user): array
    {
        return DB::table('customer_account_login_identities as identity')
            ->join('customer_accounts as account', 'account.id', '=', 'identity.customer_account_id')
            ->join('companies as company', 'company.id', '=', 'account.company_id')
            ->where('identity.user_id', $user->id)
            ->get(['company.id', 'company.company_types', 'company.two_step_required'])
            ->map(static fn (object $row): array => [
                'id' => (string) $row->id,
                'platform' => in_array('Platform', (array) json_decode((string) $row->company_types, true), true),
                'required' => (bool) $row->two_step_required,
            ])->all();
    }

    public function requiredFor(User $user): bool
    {
        if (! config('identity_access.two_step.enabled', false)) {
            return false;
        }
        if ((bool) $user->two_step_enabled) {
            return true;
        }
        foreach ($this->companies($user) as $company) {
            if (($company['platform'] && config('identity_access.two_step.platform_admins_required', true)) || $company['required']) {
                return true;
            }
        }

        return false;
    }

    public function findByPassword(string $email, string $password): ?User
    {
        $user = User::query()->where('email', mb_strtolower(trim($email)))->first();
        // An unknown address still pays for one hash check, so response time does not reveal which addresses exist.
        self::$placeholderHash ??= Hash::make('unknown-account-placeholder');
        $hash = $user?->getAuthPassword() ?? self::$placeholderHash;
        $right = Hash::check($password, $hash);

        return $user !== null && $right ? $user : null;
    }

    /**
     * Sends a code when needed.
     *
     * @return array{status: 'invalid'|'not-required'|'rate-limited'|'sent', challengeId?: string, retryAfter?: int}
     */
    public function start(string $email, string $password): array
    {
        $user = $this->findByPassword($email, $password);
        if ($user === null) {
            return ['status' => 'invalid'];
        }
        if (! $this->requiredFor($user)) {
            return ['status' => 'not-required'];
        }

        return $this->issue($user);
    }

    /**
     * Emails a fresh code to a person, with the spacing and hourly limits.
     *
     * @return array{status: 'rate-limited'|'sent', challengeId?: string, retryAfter?: int}
     */
    public function issue(User $user): array
    {
        $now = CarbonImmutable::now();
        $recent = DB::table('two_step_challenges')->where('user_id', $user->id)->where('created_at', '>', $now->subHour())->orderByDesc('created_at')->get(['created_at']);
        if ($recent->count() >= self::MAX_PER_HOUR) {
            $this->audit('two-step.rate-limited', $user, []);

            return ['status' => 'rate-limited', 'retryAfter' => 3600];
        }
        $last = $recent->first();
        if ($last !== null && CarbonImmutable::parse($last->created_at)->addSeconds(self::RESEND_SECONDS)->isFuture()) {
            return ['status' => 'rate-limited', 'retryAfter' => self::RESEND_SECONDS];
        }

        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $id = (string) Str::uuid();
        DB::table('two_step_challenges')->where('user_id', $user->id)->whereNull('consumed_at')->update(['consumed_at' => $now]);
        DB::table('two_step_challenges')->insert([
            'id' => $id,
            'user_id' => $user->id,
            'code_hash' => $this->hash($id, $code),
            'expires_at' => $now->addMinutes(self::CODE_MINUTES),
            'created_at' => $now,
        ]);
        Mail::to($user->email)->send(new TwoStepCodeMail($code, self::CODE_MINUTES));
        $this->audit('two-step.code-sent', $user, ['challengeId' => $id]);

        return ['status' => 'sent', 'challengeId' => $id];
    }

    /** Where this person stands, for the account page. @return array<string, bool> */
    public function status(User $user, OnboardingAdministration $administration): array
    {
        $companies = $this->companies($user);
        $platform = false;
        $required = false;
        foreach ($companies as $company) {
            $platform = $platform || $company['platform'];
            $required = $required || $company['required'];
        }

        return [
            'enabled' => (bool) $user->two_step_enabled,
            'requiredByCompany' => $required,
            'requiredAsPlatform' => $platform && (bool) config('identity_access.two_step.platform_admins_required', true),
            'canManageCompany' => $administration->billingAdministrator($user) !== null,
            'companyRequired' => $required,
        ];
    }

    /**
     * Turns the person's own two-step on, or off after a code sent to their email.
     *
     * @return 'saved'|'code-needed'|'code-wrong'
     */
    public function setPersonal(User $user, bool $enabled, ?string $challengeId, ?string $code): string
    {
        if (! $enabled) {
            if ($challengeId === null || $code === null) {
                return 'code-needed';
            }
            $owns = DB::table('two_step_challenges')->where('id', $challengeId)->where('user_id', $user->id)->exists();
            if (! $owns || ! $this->verify($challengeId, $code)) {
                return 'code-wrong';
            }
            DB::table('two_step_challenges')->where('id', $challengeId)->update(['consumed_at' => CarbonImmutable::now()]);
        }
        $user->forceFill(['two_step_enabled' => $enabled])->save();
        $this->audit($enabled ? 'two-step.enabled' : 'two-step.disabled', $user, []);

        return 'saved';
    }

    /** A billing administrator requires (or stops requiring) two-step for their whole company. */
    public function setCompanyRequired(User $user, bool $required, OnboardingAdministration $administration): bool
    {
        $account = $administration->billingAdministrator($user);
        if ($account === null) {
            return false;
        }
        DB::table('companies')->where('id', $account->company_id)->update(['two_step_required' => $required, 'updated_at' => CarbonImmutable::now()]);
        $this->audit($required ? 'two-step.company-required' : 'two-step.company-optional', $user, ['companyId' => (string) $account->company_id]);

        return true;
    }

    /** True when the code is right for a live challenge. Every failure looks the same to the caller. */
    public function verify(string $challengeId, string $code): bool
    {
        return DB::transaction(function () use ($challengeId, $code): bool {
            $challenge = DB::table('two_step_challenges')->where('id', $challengeId)->lockForUpdate()->first();
            $now = CarbonImmutable::now();
            if ($challenge === null || $challenge->consumed_at !== null || $challenge->verified_at !== null
                || CarbonImmutable::parse($challenge->expires_at)->isPast() || (int) $challenge->attempts >= self::MAX_TRIES) {
                return false;
            }
            $user = User::query()->find($challenge->user_id);
            $good = $user !== null && hash_equals((string) $challenge->code_hash, $this->hash($challengeId, trim($code)));
            if (! $good) {
                $attempts = (int) $challenge->attempts + 1;
                DB::table('two_step_challenges')->where('id', $challengeId)->update(['attempts' => $attempts]);
                if ($user !== null) {
                    $this->audit($attempts >= self::MAX_TRIES ? 'two-step.locked' : 'two-step.failed', $user, ['challengeId' => $challengeId]);
                }

                return false;
            }
            DB::table('two_step_challenges')->where('id', $challengeId)->update(['verified_at' => $now]);
            $this->audit('two-step.verified', $user, ['challengeId' => $challengeId]);

            return true;
        });
    }

    /** Used by the password grant: uses up the person's freshly verified challenge, once. */
    public function takeVerified(User $user): bool
    {
        $cutoff = CarbonImmutable::now()->subSeconds(self::VERIFIED_SECONDS);

        return DB::table('two_step_challenges')
            ->where('user_id', $user->id)
            ->whereNotNull('verified_at')
            ->whereNull('consumed_at')
            ->where('verified_at', '>', $cutoff)
            ->update(['consumed_at' => CarbonImmutable::now()]) > 0;
    }

    private function hash(string $challengeId, string $code): string
    {
        return hash_hmac('sha256', $code, (string) config('app.key').$challengeId);
    }

    /** @param array<string, mixed> $metadata */
    private function audit(string $action, User $user, array $metadata): void
    {
        $company = $this->companies($user)[0]['id'] ?? null;
        if ($company === null) {
            return;
        }
        $now = CarbonImmutable::now();
        DB::table('identity_onboarding_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => null,
            'company_id' => $company,
            'invitation_id' => null,
            'metadata' => json_encode(['userId' => $user->id] + $metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}
