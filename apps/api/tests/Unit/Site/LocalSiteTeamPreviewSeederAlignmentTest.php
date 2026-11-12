<?php

namespace Tests\Unit\Site;

use PHPUnit\Framework\TestCase;

final class LocalSiteTeamPreviewSeederAlignmentTest extends TestCase
{
    public function test_site_team_preview_seeds_its_account_and_site_grants_before_the_roster(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $orchestrator = file_get_contents($apiRoot.'/database/seeders/LocalSiteTeamPreviewSeeder.php');
        $grantSeeder = file_get_contents($apiRoot.'/app/Modules/IdentityAccess/Seeders/LocalSiteTeamPreviewGrantSeeder.php');

        self::assertIsString($orchestrator);
        self::assertIsString($grantSeeder);
        self::assertStringContainsString('LocalSiteAcceptancePreviewSeeder::class', $orchestrator);
        self::assertLessThan(
            strpos($orchestrator, 'LocalSiteTeamPreviewGrantSeeder::class'),
            strpos($orchestrator, 'LocalSiteAcceptancePreviewSeeder::class'),
        );
        self::assertLessThan(
            strpos($orchestrator, 'LocalSiteTeamPreviewRosterSeeder::class'),
            strpos($orchestrator, 'LocalSiteTeamPreviewGrantSeeder::class'),
        );
        self::assertStringContainsString("->where('account.id', self::CONTRACTOR_ACCOUNT_ID)", $grantSeeder);
        self::assertStringContainsString('$account->label !== \'Synthetic Site Manager (Synthetic Local Preview)\'', $grantSeeder);
        self::assertStringNotContainsString('Harborline Builders Preview Account', $grantSeeder);
    }
}
