<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\CustomerAccountLoginIdentity;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Public step: the invitee proves possession of the emailed token and sets a password.
 * The login user, customer account (with its capabilities) and login identity are
 * created together, so an invitation can never leave a half-created account behind.
 */
final readonly class AcceptCompanyInvitation
{
    public function __construct(private CompanyInvitations $invitations) {}

    /** @return array{status:'accepted'|'invalid-token'|'expired'|'email-already-registered'|'company-inactive'} */
    public function execute(string $token, string $password): array
    {
        if (strlen($token) < 32 || strlen($token) > 128) {
            return ['status' => 'invalid-token'];
        }

        return DB::transaction(function () use ($token, $password): array {
            $row = DB::table('company_user_invitations')->where('token_hash', CompanyInvitations::hashToken($token))->lockForUpdate()->first();
            if ($row === null || $row->status !== CompanyInvitations::STATUS_ISSUED) {
                return ['status' => 'invalid-token'];
            }
            $now = CarbonImmutable::now();
            if (CarbonImmutable::parse((string) $row->expires_at)->lessThanOrEqualTo($now)) {
                return ['status' => 'expired'];
            }
            $company = Company::query()->lockForUpdate()->find($row->company_id);
            if ($company === null || $company->status !== 'active') {
                return ['status' => 'company-inactive'];
            }
            if (DB::table('users')->whereRaw('LOWER(email) = ?', [$row->email])->exists()) {
                return ['status' => 'email-already-registered'];
            }

            $user = new User(['name' => $row->account_label, 'email' => $row->email, 'password' => $password]);
            $user->forceFill(['email_verified_at' => $now])->save();
            /** @var list<string> $capabilities */
            $capabilities = json_decode((string) $row->capabilities, true, 512, JSON_THROW_ON_ERROR);
            $account = CustomerAccount::query()->create([
                'id' => (string) Str::uuid(),
                'company_id' => $company->id,
                'label' => $row->account_label,
                'status' => 'active',
                'record_version' => 1,
                'company_capabilities' => $capabilities === [] ? null : $capabilities,
            ]);
            CustomerAccountLoginIdentity::query()->create(['customer_account_id' => $account->id, 'user_id' => $user->id]);

            DB::table('company_user_invitations')->where('id', $row->id)->update([
                'status' => CompanyInvitations::STATUS_ACCEPTED,
                'accepted_at' => $now,
                'accepted_customer_account_id' => $account->id,
                'record_version' => DB::raw('record_version + 1'),
                'updated_at' => $now,
            ]);
            $this->invitations->audit('invitation.accepted', $account->id, $company->id, $row->id, ['email' => $row->email]);

            return ['status' => 'accepted'];
        });
    }
}
