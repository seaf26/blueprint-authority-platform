<?php

namespace Tests\Unit\Tender;

use PHPUnit\Framework\TestCase;

final class LocalTenderRegistrationPreviewGrantSeederSafetyTest extends TestCase
{
    public function test_preview_grants_are_tender_scoped_and_leave_site_grants_unchanged(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $tenderSeeder = file_get_contents($apiRoot.'/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php');
        $siteSeeder = file_get_contents($apiRoot.'/database/seeders/LocalSiteAcceptancePreviewSeeder.php');

        self::assertIsString($tenderSeeder);
        self::assertIsString($siteSeeder);
        self::assertStringContainsString("private const TENDER_ID = 'd98ee275-8ab8-454a-bdc2-91be8b7453f6'", $tenderSeeder);
        self::assertStringContainsString("private const REGISTRATION_ID = '917b24c8-5f1c-4914-bc07-ff32b487ba85'", $tenderSeeder);
        self::assertStringContainsString("self::GRANT_ID, 'contractor-contracts-manager', ['tender.register']", $tenderSeeder);
        self::assertStringContainsString("'scope_kind' => 'tender'", $tenderSeeder);
        self::assertStringContainsString("'scope_tender_id' => self::TENDER_ID", $tenderSeeder);
        self::assertStringContainsString('$existing->scope_contract_id !== null', $tenderSeeder);
        self::assertStringContainsString('$existing->scope_company_id !== null', $tenderSeeder);
        self::assertStringContainsString('$registration->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID', $tenderSeeder);
        self::assertStringContainsString("'contract.read', 'site.ir.submit', 'site.ir.dispute'", $siteSeeder);
        self::assertStringContainsString('$existing->scope_contract_id !== LocalSiteTeamPreviewContractSeeder::CONTRACT_ID', $siteSeeder);
        self::assertStringNotContainsString("'tender.register'", $siteSeeder);
        self::assertStringNotContainsString("DB::table('tender_registrations')->insert", $tenderSeeder);
    }

    public function test_registration_representative_must_be_active_and_in_the_synthetic_contractor_company(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $tenderSeeder = file_get_contents($apiRoot.'/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php');

        self::assertIsString($tenderSeeder);
        self::assertStringContainsString('->where(\'id\', $registration->representative_customer_account_id)', $tenderSeeder);
        self::assertStringContainsString('$representative->status !== \'active\'', $tenderSeeder);
        self::assertStringContainsString('$representative->company_id !== LocalSiteTeamPreviewContractSeeder::CONTRACTOR_COMPANY_ID', $tenderSeeder);
        self::assertStringNotContainsString('$registration->representative_customer_account_id !== self::ACCOUNT_ID', $tenderSeeder);
    }

    public function test_tender_registration_and_status_preview_grants_are_separate_and_minimal(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $tenderSeeder = file_get_contents($apiRoot.'/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php');

        self::assertIsString($tenderSeeder);
        self::assertStringContainsString("self::GRANT_ID, 'contractor-contracts-manager', ['tender.register']", $tenderSeeder);
        self::assertStringContainsString("self::PREQUALIFICATION_GRANT_ID, 'contractor-contracts-manager', ['tender.prequalification.submit']", $tenderSeeder);
        self::assertStringContainsString("self::DOCUMENTS_GRANT_ID, 'contractor-estimator', ['tender.documents.read']", $tenderSeeder);
        self::assertStringContainsString("self::STATUS_GRANT_ID, 'contractor-estimator', ['tender.status.read']", $tenderSeeder);
        self::assertStringContainsString('self::OWNER_STATUS_GRANT_ID', $tenderSeeder);
        self::assertStringContainsString("'role_id' => 'owner-procurement-manager'", $tenderSeeder);
        self::assertStringContainsString("json_encode(['tender.status.read']", $tenderSeeder);
        self::assertStringContainsString("'scope_kind' => 'tender'", $tenderSeeder);
        self::assertStringContainsString("'scope_tender_id' => self::TENDER_ID", $tenderSeeder);
        self::assertStringNotContainsString("'tender.bid.submit'", $tenderSeeder);
        self::assertStringNotContainsString("'tender.open'", $tenderSeeder);
        self::assertStringNotContainsString("'tender.financial.open'", $tenderSeeder);
        self::assertStringNotContainsString("'tender.committee", $tenderSeeder);
        self::assertStringNotContainsString("'site.", $tenderSeeder);
        self::assertStringNotContainsString("'tender.signature", $tenderSeeder);
        self::assertStringNotContainsString("'tender.payment", $tenderSeeder);
        self::assertStringNotContainsString("'tender.financial.open'", $tenderSeeder);
    }
}
