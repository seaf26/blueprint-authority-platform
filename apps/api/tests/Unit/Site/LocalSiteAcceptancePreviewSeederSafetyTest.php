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

    public function test_payment_preview_identities_are_separate_and_limited_to_their_review_permissions(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $seeder = file_get_contents($apiRoot.'/database/seeders/LocalSiteAcceptancePreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString("'preview.qs@example.test', 'Synthetic Quantity Surveyor'", $seeder);
        self::assertStringContainsString("'preview.resident-engineer@example.test', 'Synthetic Resident Engineer'", $seeder);
        self::assertStringContainsString("'preview.owner-finance@example.test', 'Synthetic Owner Finance'", $seeder);
        self::assertStringContainsString("'execution-quantity-surveyor', [\n                'contract.read', 'payments.ipc.qs-certify',", $seeder);
        self::assertStringContainsString("'execution-resident-engineer', [\n                'contract.read', 'payments.ipc.re-certify',", $seeder);
        self::assertStringContainsString("'owner-finance',\n                ['contract.read', 'ipc.owner-approve'],\n                ['Payment'],\n                ['re-certified'],", $seeder);
        self::assertStringContainsString("private function ensureGrant(\n        string \$id,", $seeder);
        self::assertStringContainsString("\$restrictions = ['phases' => \$phases, 'disciplines' => ['ALL_DISCIPLINES'], 'recordStates' => \$recordStates];", $seeder);
    }

    public function test_payment_preview_queues_stay_empty_until_a_current_site_source_exists(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $seeder = file_get_contents($apiRoot.'/database/seeders/LocalSiteAcceptancePreviewSeeder.php');
        $contractSeeder = file_get_contents($apiRoot.'/app/Modules/Contracts/Seeders/LocalSiteTeamPreviewContractSeeder.php');
        $submitService = file_get_contents($apiRoot.'/app/Modules/Payments/Services/SubmitIpcClaim.php');

        self::assertIsString($seeder);
        self::assertIsString($contractSeeder);
        self::assertIsString($submitService);
        self::assertStringContainsString('assertPaymentPreviewQueuesRemainEmpty', $seeder);
        self::assertStringContainsString("DB::table('payment_ipc_claims')", $seeder);
        self::assertStringContainsString("->where('contract_id', LocalSiteTeamPreviewContractSeeder::CONTRACT_ID)", $seeder);
        self::assertStringContainsString('->exists()', $seeder);
        self::assertStringContainsString("'site_activation' => 'Locked'", $contractSeeder);
        self::assertStringContainsString("'required_handover_ref' => null", $contractSeeder);
        self::assertStringContainsString("\$contract->siteActivation === 'Available'", $submitService);
        self::assertStringNotContainsString('site_accepted_quantities', $seeder);
        self::assertStringNotContainsString("DB::table('payment_ipc_claims')->insert", $seeder);
    }
}
