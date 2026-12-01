<?php

namespace App\Modules\IdentityAccess\Console;

use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Services\CompanyInvitations;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use DomainException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Throwable;

/**
 * Creates the Platform company on first use and invites a platform administrator by email.
 * The administrator sets their own password from the emailed link, so no password is typed or logged here.
 */
final class BootstrapPlatformAdministratorCommand extends Command
{
    protected $signature = 'identity-access:bootstrap-platform-admin
        {email : Email address of the platform administrator to invite}
        {--name= : Display name for the administrator account}
        {--company-label=Blueprint Authority Platform : Label used only when the Platform company is first created}';

    protected $description = 'Invite a platform administrator, creating the Platform company if it does not exist yet.';

    public function handle(CompanyInvitations $invitations): int
    {
        $email = (string) $this->argument('email');
        $name = $this->option('name');
        $name = is_string($name) && trim($name) !== '' ? trim($name) : $email;

        try {
            $invitation = DB::transaction(function () use ($invitations, $email, $name): object {
                $company = Company::query()->where('company_types', 'like', '%"Platform"%')->lockForUpdate()->first();
                if ($company === null) {
                    $company = Company::query()->create([
                        'id' => (string) Str::uuid(),
                        'label' => (string) $this->option('company-label'),
                        'company_types' => ['Platform'],
                        'status' => 'active',
                        'record_version' => 1,
                    ]);
                    $invitations->audit('platform-company.created', null, $company->id, null, ['label' => $company->label]);
                }

                return $invitations->issue($company, $email, $name, [OnboardingAdministration::PLATFORM_ADMINISTRATOR], null);
            });
        } catch (DomainException $exception) {
            $this->error('Invitation was not issued: '.$exception->getMessage());

            return self::INVALID;
        } catch (Throwable $exception) {
            report($exception);
            $this->error('Platform administrator bootstrap could not be completed safely.');

            return self::FAILURE;
        }

        $this->info("Invitation {$invitation->id} issued to {$invitation->email}; it expires ".$invitation->expires_at->toAtomString().'.');
        $this->line('The administrator sets their password from the emailed link (with MAIL_MAILER=log the link is in storage/logs).');

        return self::SUCCESS;
    }
}
