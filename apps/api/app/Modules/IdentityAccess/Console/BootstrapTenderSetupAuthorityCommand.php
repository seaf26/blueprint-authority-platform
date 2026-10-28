<?php

namespace App\Modules\IdentityAccess\Console;

use App\Modules\IdentityAccess\Services\BootstrapTenderSetupAuthority;
use Carbon\CarbonImmutable;
use Carbon\Exceptions\InvalidFormatException;
use DomainException;
use Illuminate\Console\Command;
use Throwable;

final class BootstrapTenderSetupAuthorityCommand extends Command
{
    protected $signature = 'identity-access:bootstrap-tender-setup
        {customer-account-id : Existing active Platform customer-account UUID}
        {--owner-approval-reference= : Owner approval reference retained in the audit}
        {--reason= : Owner-authorized bootstrap reason retained in the audit}
        {--effective-until= : Explicit ISO-8601 expiry for the narrow grant}';

    protected $description = 'Run the one-time owner-authorized bootstrap for Platform Tender setup authority.';

    public function handle(BootstrapTenderSetupAuthority $bootstrap): int
    {
        $reference = $this->option('owner-approval-reference');
        $reason = $this->option('reason');
        $until = $this->option('effective-until');
        if (! is_string($reference) || ! is_string($reason) || ! is_string($until)) {
            $this->error('Owner approval reference, reason, and effective-until are required.');

            return self::INVALID;
        }

        try {
            $result = $bootstrap->execute((string) $this->argument('customer-account-id'), $reference, $reason, CarbonImmutable::parse($until));
        } catch (DomainException|InvalidFormatException $exception) {
            $this->error($exception->getMessage());

            return self::INVALID;
        } catch (Throwable $exception) {
            report($exception);
            $this->error('Tender setup bootstrap could not be completed safely.');

            return self::FAILURE;
        }

        $this->info("Tender setup bootstrap {$result['status']}; grant {$result['grant_id']}.");

        return self::SUCCESS;
    }
}
