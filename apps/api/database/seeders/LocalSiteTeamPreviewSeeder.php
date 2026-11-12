<?php

namespace Database\Seeders;

use App\Modules\Contracts\Seeders\LocalSiteTeamPreviewContractSeeder;
use App\Modules\IdentityAccess\Seeders\LocalSiteTeamPreviewGrantSeeder;
use App\Modules\Site\Seeders\LocalSiteTeamPreviewRosterSeeder;
use Illuminate\Database\Seeder;
use RuntimeException;

final class LocalSiteTeamPreviewSeeder extends Seeder
{
    public function run(): void
    {
        if (! app()->environment('local')) {
            throw new RuntimeException('The Site team preview fixture can only be seeded in the local environment.');
        }

        $this->call([
            LocalSiteTeamPreviewContractSeeder::class,
            LocalSiteAcceptancePreviewSeeder::class,
            LocalSiteTeamPreviewGrantSeeder::class,
            LocalSiteTeamPreviewRosterSeeder::class,
        ]);
    }
}
