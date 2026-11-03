<?php

namespace Tests\Unit\Site;

use PHPUnit\Framework\TestCase;

final class LocalSiteAcceptancePreviewSeederSafetyTest extends TestCase
{
    public function test_local_preview_data_cannot_fabricate_design_approval_or_unlock_site(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $acceptanceSeeder = file_get_contents($apiRoot.'/database/seeders/LocalSiteAcceptancePreviewSeeder.php');
        $contractSeeder = file_get_contents($apiRoot.'/app/Modules/Contracts/Seeders/LocalSiteTeamPreviewContractSeeder.php');

        self::assertIsString($acceptanceSeeder);
        self::assertIsString($contractSeeder);
        self::assertStringNotContainsString("insertIfAbsent('design_revision_ceo_decisions'", $acceptanceSeeder);
        self::assertStringNotContainsString("'decision' => 'approved'", $acceptanceSeeder);
        self::assertDoesNotMatchRegularExpression("/'status'\s*=>\s*'approved(?:-for-field)?'/", $acceptanceSeeder);
        self::assertStringNotContainsString("'site_activation' => 'Available'", $acceptanceSeeder);
        self::assertStringNotContainsString("'site_activation' => 'Available'", $contractSeeder);
        self::assertStringContainsString("'site_activation' => 'Locked'", $contractSeeder);
        self::assertStringContainsString('JSON_THROW_ON_ERROR', $contractSeeder);
        self::assertStringContainsString('ensurePreviewContractRemainsLocked', $acceptanceSeeder);
        self::assertStringContainsString("'status' => 'submitted'", $acceptanceSeeder);
        self::assertStringContainsString("'evidence_uploaded_at'", $acceptanceSeeder);
    }
}
