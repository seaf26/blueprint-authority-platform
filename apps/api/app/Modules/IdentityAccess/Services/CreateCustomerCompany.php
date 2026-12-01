<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\DTOs\CreateCompany;
use DomainException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Platform administrators create a customer company and invite its first administrator in one transaction. */
final readonly class CreateCustomerCompany
{
    /** @var list<string> */
    public const TYPES = ['Owner', 'Consultant', 'Contractor'];

    public function __construct(
        private OnboardingAdministration $administration,
        private CompanyService $companies,
        private CompanyInvitations $invitations,
    ) {}

    /**
     * @param  list<string>  $types
     * @return array{status:string,data?:array<string,mixed>}
     */
    public function execute(User $user, string $label, array $types, string $adminEmail, string $adminLabel): array
    {
        if ($this->administration->platformAdministrator($user) === null) {
            return ['status' => 'denied'];
        }
        $label = trim($label);
        if ($label === '' || mb_strlen($label) > 255 || $types === [] || array_diff($types, self::TYPES) !== [] || count($types) !== count(array_unique($types))) {
            return ['status' => 'invalid-company'];
        }

        try {
            return DB::transaction(function () use ($user, $label, $types, $adminEmail, $adminLabel): array {
                $actor = $this->administration->platformAdministrator($user);
                if ($actor === null) {
                    return ['status' => 'denied'];
                }
                $company = $this->companies->create(new CreateCompany((string) Str::uuid(), $label, $types));
                $invitation = $this->invitations->issue(
                    $company,
                    $adminEmail,
                    $adminLabel,
                    [OnboardingAdministration::COMPANY_ADMINISTRATOR, OnboardingAdministration::BILLING_ADMINISTRATOR],
                    $actor->id,
                );
                $this->invitations->audit('company.created', $actor->id, $company->id, $invitation->id, ['label' => $label, 'types' => $types]);

                return ['status' => 'created', 'data' => [
                    'company_id' => $company->id,
                    'label' => $company->label,
                    'company_types' => $company->company_types,
                    'first_administrator_invitation_id' => $invitation->id,
                    'invited_email' => $invitation->email,
                    'expires_at' => $invitation->expires_at->toAtomString(),
                ]];
            });
        } catch (DomainException $exception) {
            return ['status' => in_array($exception->getMessage(), ['invalid-email', 'invalid-label', 'email-already-registered', 'email-invited-elsewhere'], true)
                ? $exception->getMessage()
                : 'invalid-company'];
        }
    }
}
