<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Rebuilds the synthetic multi-module dashboard preview through guarded module seeders. */
final class LocalDashboardPreviewSeeder extends Seeder
{
    public function run(): void
    {
        $connection = DB::connection();
        if (! app()->environment('local') || $connection->getDriverName() !== 'mysql'
            || $connection->getDatabaseName() !== 'blueprint_authority_platform_local'
            || ! in_array($connection->getConfig('host'), ['localhost', '127.0.0.1', '::1'], true)) {
            throw new RuntimeException('Dashboard preview seeding requires APP_ENV=local and the loopback blueprint_authority_platform_local MySQL database.');
        }

        $this->call([
            LocalTenderModulePreviewSeeder::class,
            LocalDesignRevisionPreviewSeeder::class,
            LocalTenderModulePreviewSeeder::class,
            LocalSiteTeamPreviewSeeder::class,
        ]);
    }
}
