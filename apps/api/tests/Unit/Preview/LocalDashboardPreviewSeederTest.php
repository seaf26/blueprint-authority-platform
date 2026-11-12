<?php

namespace Tests\Unit\Preview;

use PHPUnit\Framework\TestCase;

final class LocalDashboardPreviewSeederTest extends TestCase
{
    public function test_orchestrator_is_loopback_only_and_runs_module_seeders_in_dependency_order(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $seeder = file_get_contents($apiRoot.'/database/seeders/LocalDashboardPreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString("! app()->environment('local')", $seeder);
        self::assertStringContainsString('$connection->getDatabaseName() !== \'blueprint_authority_platform_local\'', $seeder);
        self::assertStringContainsString("['localhost', '127.0.0.1', '::1']", $seeder);
        self::assertStringContainsString('LocalTenderModulePreviewSeeder::class', $seeder);
        self::assertStringContainsString('LocalDesignRevisionPreviewSeeder::class', $seeder);
        self::assertStringContainsString('LocalSiteTeamPreviewSeeder::class', $seeder);
        self::assertLessThan(
            strpos($seeder, 'LocalDesignRevisionPreviewSeeder::class'),
            strpos($seeder, 'LocalTenderModulePreviewSeeder::class'),
        );
        self::assertLessThan(
            strpos($seeder, 'LocalSiteTeamPreviewSeeder::class'),
            strpos($seeder, 'LocalDesignRevisionPreviewSeeder::class'),
        );
    }
}
