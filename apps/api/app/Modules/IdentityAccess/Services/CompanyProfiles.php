<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * A company's letterhead (names, contact lines, logo) for printed site forms. Owner request 2026-12-08: the logo on the
 * forms is not fixed; each Owner, Consultant and Contractor keeps its own here. Company administrators edit their own
 * company's letterhead. People on a contract read the letterheads of that contract's parties only.
 */
final class CompanyProfiles
{
    public const TEXT_LIMITS = ['name_en' => 160, 'name_ar' => 160, 'address' => 300, 'phone' => 80, 'email' => 160, 'website' => 160];

    /** Paper layout choices (owner request 2026-12-13). Null keeps the standard layout. */
    public const LAYOUT_CHOICES = ['logo_position' => ['left', 'center', 'right'], 'second_logo' => ['none', 'owner', 'consultant', 'contractor']];

    public const LOGO_MAX_BYTES = 524288;

    /** @var array<int,string> Media types we accept, keyed by what the file's own bytes say. SVG is refused: it can carry script. */
    private const LOGO_TYPES = [IMAGETYPE_PNG => 'image/png', IMAGETYPE_JPEG => 'image/jpeg', IMAGETYPE_WEBP => 'image/webp'];

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private OnboardingAdministration $administration,
    ) {}

    /** @return array{status:'available',profile:array<string,mixed>}|array{status:'not-found'} */
    public function readOwn(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'not-found'];
        }

        return ['status' => 'available', 'profile' => $this->present((string) $account->company_id, true)
            + ['can_edit' => $this->administration->companyAdministrator($user) !== null]];
    }

    /**
     * @param  array<string,string|null>  $changes  known text keys only; null or blank clears a line
     * @return array{status:'updated',profile:array<string,mixed>}|array{status:'denied'|'conflict'}
     */
    public function saveText(User $user, array $changes, int $expectedVersion): array
    {
        return $this->write($user, $expectedVersion, function () use ($changes): array {
            $row = [];
            foreach ($changes as $key => $value) {
                $value = $value === null ? null : trim($value);
                $row[$key] = $value === '' ? null : $value;
            }

            return $row;
        });
    }

    /** @return array{status:'updated',profile:array<string,mixed>}|array{status:'denied'|'conflict'|'invalid'} */
    public function saveLogo(User $user, string $bytes, int $expectedVersion): array
    {
        $mediaType = $this->logoMediaType($bytes);
        if ($mediaType === null) {
            return ['status' => 'invalid'];
        }

        return $this->write($user, $expectedVersion, static fn (): array => [
            'logo_media_type' => $mediaType, 'logo_base64' => base64_encode($bytes),
        ]);
    }

    /** @return array{status:'updated',profile:array<string,mixed>}|array{status:'denied'|'conflict'} */
    public function removeLogo(User $user, int $expectedVersion): array
    {
        return $this->write($user, $expectedVersion, static fn (): array => ['logo_media_type' => null, 'logo_base64' => null]);
    }

    /**
     * Letterheads of the Owner, the appointed Consultant(s) and the Contractor of one contract, for printing a form.
     * Only someone whose company is one of those parties may read them.
     *
     * @return array{status:'available',letterhead:array<string,mixed>}|array{status:'not-found'}
     */
    public function contractLetterhead(User $user, string $contractId): array
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = DB::table('contracts')->where('id', $contractId)->first(['id', 'project_id', 'owner_company_id', 'awarded_company_id']);
        if ($account === null || $contract === null) {
            return ['status' => 'not-found'];
        }
        $consultants = DB::table('execution_appointments')->where('contract_id', $contractId)->where('status', 'active')
            ->where('effective_from', '<=', now())->where('effective_until', '>', now())
            ->orderBy('effective_from')->pluck('company_id')->map(static fn ($id): string => (string) $id)->unique()->values()->all();
        $parties = array_merge([(string) $contract->owner_company_id, (string) $contract->awarded_company_id], $consultants);
        if (! in_array((string) $account->company_id, $parties, true)) {
            return ['status' => 'not-found'];
        }
        $project = DB::table('projects')->where('id', $contract->project_id)->first(['id', 'label']);
        $viewer = DB::table('company_profiles')->where('company_id', $account->company_id)->first(['logo_position', 'second_logo']);

        return ['status' => 'available', 'letterhead' => [
            'contract_id' => (string) $contract->id,
            'project' => ['id' => (string) $contract->project_id, 'label' => $project?->label],
            'owner' => $this->present((string) $contract->owner_company_id, false),
            'consultants' => array_map(fn (string $id): array => $this->present($id, false), $consultants),
            'contractor' => $this->present((string) $contract->awarded_company_id, false),
            // The layout the reader's own company chose for the papers its people print.
            'viewer' => [
                'company_id' => (string) $account->company_id,
                'logo_position' => $viewer?->logo_position,
                'second_logo' => $viewer?->second_logo,
            ],
        ]];
    }

    /**
     * @param  callable():array<string,mixed>  $columns
     * @return array{status:'updated',profile:array<string,mixed>}|array{status:'denied'|'conflict'}
     */
    private function write(User $user, int $expectedVersion, callable $columns): array
    {
        return DB::transaction(function () use ($user, $expectedVersion, $columns): array {
            $admin = $this->administration->companyAdministrator($user);
            if ($admin === null) {
                return ['status' => 'denied'];
            }
            $companyId = (string) $admin->company_id;
            $row = DB::table('company_profiles')->where('company_id', $companyId)->lockForUpdate()->first();
            $current = $row === null ? 0 : (int) $row->record_version;
            if ($current !== $expectedVersion) {
                return ['status' => 'conflict'];
            }
            $now = now();
            $values = $columns() + ['record_version' => $current + 1, 'updated_by_customer_account_id' => $admin->id, 'updated_at' => $now];
            if ($row === null) {
                DB::table('company_profiles')->insert($values + ['company_id' => $companyId, 'created_at' => $now]);
            } else {
                DB::table('company_profiles')->where('company_id', $companyId)->update($values);
            }

            return ['status' => 'updated', 'profile' => $this->present($companyId, true) + ['can_edit' => true]];
        });
    }

    /** @return array<string,mixed> */
    private function present(string $companyId, bool $withVersion): array
    {
        $company = DB::table('companies')->where('id', $companyId)->first(['id', 'label', 'company_types']);
        $row = DB::table('company_profiles')->where('company_id', $companyId)->first();
        $types = $company === null ? [] : json_decode((string) $company->company_types, true);
        $profile = [
            'company_id' => $companyId,
            'company_label' => $company?->label,
            'company_types' => is_array($types) ? array_values($types) : [],
            'name_en' => $row?->name_en, 'name_ar' => $row?->name_ar, 'address' => $row?->address,
            'phone' => $row?->phone, 'email' => $row?->email, 'website' => $row?->website,
            'logo' => $row !== null && $row->logo_base64 !== null && $row->logo_media_type !== null
                ? 'data:'.$row->logo_media_type.';base64,'.$row->logo_base64 : null,
            'logo_position' => $row?->logo_position,
            'second_logo' => $row?->second_logo,
        ];

        return $withVersion ? $profile + ['record_version' => $row === null ? 0 : (int) $row->record_version] : $profile;
    }

    private function logoMediaType(string $bytes): ?string
    {
        if ($bytes === '' || strlen($bytes) > self::LOGO_MAX_BYTES) {
            return null;
        }
        $info = @getimagesizefromstring($bytes);
        if (! is_array($info) || ! isset(self::LOGO_TYPES[$info[2]]) || $info[0] < 16 || $info[1] < 16 || $info[0] > 4000 || $info[1] > 4000) {
            return null;
        }

        return self::LOGO_TYPES[$info[2]];
    }
}
