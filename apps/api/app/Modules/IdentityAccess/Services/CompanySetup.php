<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Spec 362: a contractor company created by a tender invitation email fills in its own details (names, phone,
 * address; logo optional) after its first sign-in, before it uses the app.
 */
final class CompanySetup
{
    public const FIELDS = ['name_en', 'name_ar', 'phone', 'address'];

    public function __construct(
        private OnboardingAdministration $administration,
        private CompanyProfiles $profiles,
    ) {}

    /** True while the person's company still has to fill in its details and the person is its administrator. */
    public function required(User $user): bool
    {
        $admin = $this->administration->companyAdministrator($user);

        return $admin !== null && (bool) DB::table('companies')->where('id', $admin->company_id)->value('profile_setup_required');
    }

    /**
     * @param  array<string,string|null>  $details  the four FIELDS, already length-checked
     * @return array{status:'updated',profile:array<string,mixed>}|array{status:'denied'|'conflict'|'done'|'name-required'}
     */
    public function finish(User $user, array $details, int $expectedVersion): array
    {
        $clean = [];
        foreach (self::FIELDS as $key) {
            $value = $details[$key] ?? null;
            $value = $value === null ? null : trim($value);
            $clean[$key] = $value === '' ? null : $value;
        }
        $name = $clean['name_en'] ?? $clean['name_ar'];
        if ($name === null) {
            return ['status' => 'name-required'];
        }

        return DB::transaction(function () use ($user, $clean, $name, $expectedVersion): array {
            $admin = $this->administration->companyAdministrator($user);
            if ($admin === null) {
                return ['status' => 'denied'];
            }
            $companyId = (string) $admin->company_id;
            $company = DB::table('companies')->where('id', $companyId)->lockForUpdate()->first(['label', 'record_version', 'profile_setup_required']);
            if ($company === null || ! (bool) $company->profile_setup_required) {
                return ['status' => 'done'];
            }
            $saved = $this->profiles->saveText($user, $clean, $expectedVersion);
            if ($saved['status'] !== 'updated') {
                return $saved;
            }
            $now = now();
            DB::table('companies')->where('id', $companyId)->update([
                'label' => $name, 'profile_setup_required' => false,
                'record_version' => (int) $company->record_version + 1, 'updated_at' => $now,
            ]);
            // The first account was labelled with the name the owner typed; it follows the company's own name.
            DB::table('customer_accounts')->where('company_id', $companyId)->where('label', $company->label)
                ->update(['label' => $name, 'record_version' => DB::raw('record_version + 1'), 'updated_at' => $now]);

            return ['status' => 'updated', 'profile' => $this->profiles->readOwn($user)['profile'] ?? []];
        });
    }
}
