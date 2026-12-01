<?php

namespace App\Modules\IdentityAccess\Services;

use App\Modules\IdentityAccess\Mail\CompanyInvitationMail;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CompanyUserInvitation;
use Carbon\CarbonImmutable;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;

/**
 * Issues, revokes and audits company invitations. Callers own the transaction.
 * Only a SHA-256 of the token is stored; the raw token leaves the system once, by email,
 * after the surrounding transaction commits.
 */
final readonly class CompanyInvitations
{
    public const STATUS_ISSUED = 'issued';

    public const STATUS_ACCEPTED = 'accepted';

    public const STATUS_REVOKED = 'revoked';

    /** @param list<string> $capabilities */
    public function issue(Company $company, string $email, string $accountLabel, array $capabilities, ?string $invitedByAccountId): CompanyUserInvitation
    {
        $email = self::normalizeEmail($email);
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false || mb_strlen($email) > 255) {
            throw new DomainException('invalid-email');
        }
        if (trim($accountLabel) === '' || mb_strlen($accountLabel) > 255) {
            throw new DomainException('invalid-label');
        }
        if (DB::table('users')->whereRaw('LOWER(email) = ?', [$email])->exists()) {
            throw new DomainException('email-already-registered');
        }
        $now = CarbonImmutable::now();
        $open = DB::table('company_user_invitations')
            ->where('email', $email)
            ->where('status', self::STATUS_ISSUED)
            ->where('expires_at', '>', $now)
            ->lockForUpdate()
            ->get();
        if ($open->contains(fn (object $row): bool => $row->company_id !== $company->id)) {
            throw new DomainException('email-invited-elsewhere');
        }
        foreach ($open as $previous) {
            $this->markRevoked($previous->id, $now);
        }

        $token = Str::random(48);
        $ttlHours = max(1, (int) config('identity_access.onboarding.invitation_ttl_hours', 72));
        $invitation = CompanyUserInvitation::query()->create([
            'id' => (string) Str::uuid(),
            'company_id' => $company->id,
            'email' => $email,
            'account_label' => trim($accountLabel),
            'capabilities' => array_values(array_unique($capabilities)),
            'token_hash' => self::hashToken($token),
            'status' => self::STATUS_ISSUED,
            'invited_by_customer_account_id' => $invitedByAccountId,
            'expires_at' => $now->addHours($ttlHours),
            'record_version' => 1,
        ]);
        $this->audit('invitation.issued', $invitedByAccountId, $company->id, $invitation->id, ['email' => $email, 'capabilities' => $invitation->capabilities]);

        $acceptUrl = rtrim((string) config('identity_access.onboarding.web_url'), '/').'/auth/v2/set-password?token='.$token;
        $mail = new CompanyInvitationMail($company->label, $invitation->account_label, $acceptUrl, $invitation->expires_at->utc()->format('Y-m-d H:i'));
        DB::afterCommit(static function () use ($email, $mail): void {
            Mail::to($email)->queue($mail);
        });

        return $invitation;
    }

    public function revoke(string $invitationId, string $actorAccountId, string $companyId): bool
    {
        $row = DB::table('company_user_invitations')->where('id', $invitationId)->where('company_id', $companyId)->lockForUpdate()->first();
        if ($row === null || $row->status !== self::STATUS_ISSUED) {
            return false;
        }
        $this->markRevoked($invitationId, CarbonImmutable::now());
        $this->audit('invitation.revoked', $actorAccountId, $companyId, $invitationId, ['email' => $row->email]);

        return true;
    }

    /** @param array<string,mixed> $metadata */
    public function audit(string $action, ?string $actorAccountId, string $companyId, ?string $invitationId, array $metadata): void
    {
        $now = CarbonImmutable::now();
        DB::table('identity_onboarding_audits')->insert([
            'id' => (string) Str::uuid(),
            'action' => $action,
            'actor_customer_account_id' => $actorAccountId,
            'company_id' => $companyId,
            'invitation_id' => $invitationId,
            'metadata' => json_encode($metadata, JSON_THROW_ON_ERROR),
            'occurred_at' => $now,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    public static function hashToken(string $token): string
    {
        return hash('sha256', $token);
    }

    private function markRevoked(string $invitationId, CarbonImmutable $at): void
    {
        DB::table('company_user_invitations')->where('id', $invitationId)->update([
            'status' => self::STATUS_REVOKED,
            'revoked_at' => $at,
            'record_version' => DB::raw('record_version + 1'),
            'updated_at' => $at,
        ]);
    }
}
