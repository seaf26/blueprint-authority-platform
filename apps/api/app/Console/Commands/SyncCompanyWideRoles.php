<?php

namespace App\Console\Commands;

use App\Modules\IdentityAccess\Services\CompanyWideRoleSync;
use Illuminate\Console\Command;

/** Gives whole-company roles on new projects, tenders and contracts, and removes them when the whole-company role goes. */
class SyncCompanyWideRoles extends Command
{
    protected $signature = 'access:sync-company-wide-roles';

    protected $description = 'Apply whole-company roles to every project, tender and contract of each company.';

    public function handle(CompanyWideRoleSync $sync): int
    {
        $sync->syncAll();

        return self::SUCCESS;
    }
}
