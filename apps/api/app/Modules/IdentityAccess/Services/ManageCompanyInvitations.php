<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use DomainException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Company administrators manage their own company's invitations; platform
 * administrators may manage any company's (used for the first administrator).
 */
final readonly class ManageCompanyInvitations
{
    private const ISSUE_ERRORS = ['invalid-email', 'invalid-label', 'email-already-registered', 'email-invited-elsewhere'];

    public function __construct(
        private OnboardingAdministration $administration,
        private CompanyInvitations $invitations,
    ) {}

    /**
     * @param  list<string>  $capabilities
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function invite(User $user, string $email, string $label, array $capabilities): array
    {
        if (array_diff($capabilities, OnboardingAdministration::DELEGABLE_CAPABILITIES) !== []) {
            return ['status' => 'invalid-capability'];
        }

        return $this->guarded(function () use ($user, $email, $label, $capabilities): array {
            $actor = $this->administration->companyAdministrator($user);
            if ($actor === null) {
                return ['status' => 'denied'];
            }
            $invitation = $this->invitations->issue($this->company($actor->company_id), $email, $label, $capabilities, $actor->id);

            return ['status' => 'created', 'data' => $this->present($invitation->getAttributes())];
        });
    }

    /** @return array{status:string,data?:array<string,mixed>} */
    public function resend(User $user, string $invitationId): array
    {
        return $this->guarded(function () use ($user, $invitationId): array {
            [$actor, $companyId] = $this->scope($user, $invitationId);
            if ($actor === null) {
                return ['status' => 'denied'];
            }
            $previous = DB::table('company_user_invitations')->where('id', $invitationId)->where('company_id', $companyId)->lockForUpdate()->first();
            if ($previous === null || $previous->status === CompanyInvitations::STATUS_ACCEPTED) {
                return ['status' => 'not-found'];
            }
            /** @var list<string> $capabilities */
            $capabilities = json_decode((string) $previous->capabilities, true, 512, JSON_THROW_ON_ERROR);
            $invitation = $this->invitations->issue($this->company($companyId), $previous->email, $previous->account_label, $capabilities, $actor);

            return ['status' => 'created', 'data' => $this->present($invitation->getAttributes())];
        });
    }

    /** @return array{status:string} */
    public function revoke(User $user, string $invitationId): array
    {
        return $this->guarded(function () use ($user, $invitationId): array {
            [$actor, $companyId] = $this->scope($user, $invitationId);
            if ($actor === null) {
                return ['status' => 'denied'];
            }

            return ['status' => $this->invitations->revoke($invitationId, $actor, $companyId) ? 'revoked' : 'not-found'];
        });
    }

    /** @return array{status:string,items?:list<array<string,mixed>>} */
    public function list(User $user, ?string $companyId = null): array
    {
        $companyAdmin = $this->administration->companyAdministrator($user);
        if ($companyAdmin !== null) {
            $companyId = $companyAdmin->company_id;
        } elseif ($this->administration->platformAdministrator($user) === null || $companyId === null) {
            return ['status' => 'denied'];
        }

        $items = DB::table('company_user_invitations')->where('company_id', $companyId)
            ->orderByDesc('created_at')->limit(200)->get()
            ->map(fn (object $row): array => $this->present((array) $row))->all();

        return ['status' => 'ok', 'items' => $items];
    }

    /**
     * The accounts of the caller's own company, so an administrator can pick a colleague when granting access.
     *
     * @return array{status:string,items?:list<array<string,mixed>>}
     */
    public function members(User $user): array
    {
        $admin = $this->administration->companyAdministrator($user);
        if ($admin === null) {
            return ['status' => 'denied'];
        }
        $items = DB::table('customer_accounts as account')
            ->leftJoin('customer_account_login_identities as identity', 'identity.customer_account_id', '=', 'account.id')
            ->leftJoin('users as login', 'login.id', '=', 'identity.user_id')
            ->where('account.company_id', $admin->company_id)
            ->orderBy('account.label')->limit(500)
            ->get(['account.id', 'account.label', 'account.status', 'account.company_capabilities', 'login.email'])
            ->map(static function (object $row): array {
                $capabilities = $row->company_capabilities === null ? [] : json_decode((string) $row->company_capabilities, true, 512, JSON_THROW_ON_ERROR);

                return [
                    'account_id' => $row->id,
                    'label' => $row->label,
                    'email' => $row->email,
                    'status' => $row->status,
                    'capabilities' => is_array($capabilities) ? array_values($capabilities) : [],
                ];
            })->all();

        return ['status' => 'ok', 'items' => $items];
    }

    /** @return array{0:?string,1:?string} actor account id and the company the invitation must belong to */
    private function scope(User $user, string $invitationId): array
    {
        $companyAdmin = $this->administration->companyAdministrator($user);
        if ($companyAdmin !== null) {
            return [$companyAdmin->id, $companyAdmin->company_id];
        }
        $platform = $this->administration->platformAdministrator($user);
        if ($platform === null) {
            return [null, null];
        }
        $companyId = DB::table('company_user_invitations')->where('id', $invitationId)->value('company_id');

        return [$platform->id, is_string($companyId) ? $companyId : null];
    }

    private function company(?string $companyId): Company
    {
        return Company::query()->findOrFail($companyId);
    }

    /**
     * @param  array<string,mixed>  $row
     * @return array<string,mixed>
     */
    private function present(array $row): array
    {
        $capabilities = $row['capabilities'];

        return [
            'invitation_id' => $row['id'],
            'company_id' => $row['company_id'],
            'email' => $row['email'],
            'account_label' => $row['account_label'],
            'capabilities' => is_string($capabilities) ? json_decode($capabilities, true, 512, JSON_THROW_ON_ERROR) : $capabilities,
            'status' => $row['status'],
            'expires_at' => $this->iso($row['expires_at']),
            'accepted_at' => $this->iso($row['accepted_at'] ?? null),
        ];
    }

    private function iso(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse((string) $value)->utc()->toAtomString();
    }

    /**
     * @param  callable():array{status:string,data?:array<string,mixed>}  $work
     * @return array{status:string,data?:array<string,mixed>}
     */
    private function guarded(callable $work): array
    {
        try {
            /** @var array{status:string,data?:array<string,mixed>} $result */
            $result = DB::transaction(static fn (): array => $work());

            return $result;
        } catch (DomainException $exception) {
            return ['status' => in_array($exception->getMessage(), self::ISSUE_ERRORS, true) ? $exception->getMessage() : 'invalid-request'];
        }
    }
}
