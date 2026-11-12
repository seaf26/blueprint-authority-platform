<?php

namespace Tests\Unit\Tender;

use PHPUnit\Framework\TestCase;

final class LocalTenderSecondBidderPreviewSeederSafetyTest extends TestCase
{
    public function test_second_local_bidder_is_isolated_qualified_acknowledged_and_has_a_technical_only_immutable_receipt(): void
    {
        $apiRoot = dirname(__DIR__, 3);
        $seeder = file_get_contents($apiRoot.'/database/seeders/LocalTenderModulePreviewSeeder.php');
        $repository = file_get_contents($apiRoot.'/app/Modules/Tender/Repositories/Eloquent/EloquentTenderSealedBidRepository.php');

        self::assertIsString($seeder);
        self::assertIsString($repository);
        self::assertStringContainsString("private const QUALIFIED_CONTRACTOR_COMPANY = 'e3000000-0000-4000-8000-000000000700'", $seeder);
        self::assertStringContainsString("private const QUALIFIED_CONTRACTOR_ACCOUNT = 'e3000000-0000-4000-8000-000000000701'", $seeder);
        self::assertStringContainsString("'preview.qualified-contractor@example.test'", $seeder);
        self::assertStringContainsString("'owner-procurement-manager', ['tender.evaluation.configure', 'tender.award.approve']", $seeder);
        self::assertStringContainsString("'contractor-contracts-manager', ['tender.register', 'tender.prequalification.submit', 'tender.bid.draft.write']", $seeder);
        self::assertStringContainsString("'contractor-estimator', ['tender.documents.read', 'tender.status.read', 'tender.addendum.acknowledge', 'tender.bid.submit']", $seeder);
        self::assertStringContainsString("'scope_kind' => 'tender'", $seeder);
        self::assertStringContainsString("'scope_tender_id' => self::TENDER", $seeder);
        self::assertStringContainsString("'status' => 'submitted'", $seeder);
        self::assertStringContainsString("'decision' => 'Pass'", $seeder);
        self::assertStringContainsString("'mediaType' => 'application/pdf'", $seeder);
        self::assertStringContainsString("'expiresAt' => \$expiresAt", $seeder);
        self::assertStringContainsString("DB::table('tender_addendum_acknowledgements')->insert", $seeder);
        self::assertStringContainsString("'financial_envelope_id' => null", $seeder);
        self::assertStringContainsString("'server_received_at' => now()->subSecond()", $seeder);
        self::assertStringContainsString("'command_id' => 'local-preview-qualified-technical-receipt-001'", $seeder);
        self::assertStringContainsString('$bid->server_received_at === null', $seeder);
        self::assertStringContainsString('$bid->submitted_by_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT', $seeder);
        self::assertStringContainsString("\$bid->command_id !== 'local-preview-qualified-technical-receipt-001'", $seeder);
        self::assertStringContainsString("\$bid->command_fingerprint !== hash('sha256', 'local-preview-qualified-technical-receipt-001')", $seeder);
        self::assertStringContainsString("DB::table('tender_sealed_bid_evidence')->insert", $seeder);
        self::assertStringContainsString("DB::table('tender_bid_team_members')->insert", $seeder);
        self::assertStringContainsString("'name' => 'Mariam Adel'", $seeder);
        self::assertStringNotContainsString("DB::table('tender_bid_draft_financial_envelopes')->insert", $seeder);
        self::assertStringNotContainsString("'owner-tender-committee-chair', ['tender.opening.attend', 'tender.bid.open']", $seeder);
        self::assertStringNotContainsString("'tender.financial.open'", $seeder);
        self::assertStringContainsString("'financial_envelope_id' => is_string(\$financialEnvelopeId) ? \$financialEnvelopeId : null", $repository);
    }

    public function test_preview_seed_reruns_only_narrow_the_two_known_gated_tender_permissions(): void
    {
        $seeder = file_get_contents(dirname(__DIR__, 3).'/database/seeders/LocalTenderModulePreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString("'e3000000-0000-4000-8000-000000000105' => ['tender.bid.open']", $seeder);
        self::assertStringContainsString("'grant_version' => ((int) \$existing->grant_version) + 1", $seeder);
        self::assertStringContainsString("'record_version' => ((int) \$existing->record_version) + 1", $seeder);
        self::assertStringContainsString('array_diff($removedPermissions, $removableGatedPermissions) !== []', $seeder);
    }

    public function test_deterministic_child_rows_accept_only_matching_reruns_and_fail_closed_on_conflicts(): void
    {
        $seeder = file_get_contents(dirname(__DIR__, 3).'/database/seeders/LocalTenderModulePreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString('private function ensureQualificationEvidence', $seeder);
        self::assertStringContainsString("where('attempt_id', \$attemptId)->where('evidence_kind', \$kind)", $seeder);
        self::assertStringContainsString("where('attempt_id', \$attemptId)->where('file_version_id', \$fileVersionId)->exists()", $seeder);
        self::assertStringContainsString('$row->id !== $id || $row->attempt_id !== $attemptId', $seeder);
        self::assertStringContainsString('$row->file_version_id !== $fileVersionId', $seeder);
        self::assertStringContainsString('$row->evidence_kind !== $kind', $seeder);
        self::assertStringContainsString('$this->json($row->evidence_ref) !== $evidenceRef', $seeder);
        self::assertStringContainsString('private function ensureAddendumRecipient', $seeder);
        self::assertStringContainsString("where('addendum_id', \$addendumId)->where('company_id', \$companyId)", $seeder);
        self::assertStringContainsString('$row->id !== $id || $row->addendum_id !== $addendumId', $seeder);
        self::assertStringContainsString('$row->tender_package_id !== self::TENDER', $seeder);
        self::assertStringContainsString('$row->project_id !== self::PROJECT', $seeder);
        self::assertStringContainsString('$row->company_id !== $companyId', $seeder);
        self::assertStringContainsString('private function ensureDraftEvidence', $seeder);
        self::assertStringContainsString("where('draft_id', \$draftId)->where('envelope', \$envelope)", $seeder);
        self::assertStringContainsString("where('draft_id', \$draftId)->where('file_version_id', \$fileVersionId)->exists()", $seeder);
        self::assertStringContainsString('$row->id !== $id || $row->draft_id !== $draftId', $seeder);
        self::assertStringContainsString('$row->file_version_id !== $fileVersionId', $seeder);
        self::assertStringContainsString('$row->envelope !== $envelope', $seeder);
        self::assertStringContainsString('$row->command_id !== $commandId', $seeder);
        self::assertStringContainsString('$this->json($row->evidence_ref) !== $reference', $seeder);
        self::assertStringContainsString('private function ensureDraftTeamMember', $seeder);
        self::assertStringContainsString("where('draft_id', \$draftId)->where('cv_file_version_id', \$cvFileVersionId)->exists()", $seeder);
        self::assertStringContainsString('$row->name !== $name || $row->role !== $role', $seeder);
        self::assertStringContainsString('$row->cv_file_version_id !== $cvFileVersionId || (int) $row->cv_version !== 1', $seeder);
        self::assertStringContainsString('$row->command_id !== $commandId', $seeder);
        self::assertStringContainsString('private function ensureSealedBidEvidence', $seeder);
        self::assertStringContainsString("where('sealed_bid_id', \$sealedBidId)->where('envelope', \$envelope)", $seeder);
        self::assertStringContainsString("where('sealed_bid_id', \$sealedBidId)->where('file_version_id', \$fileVersionId)->exists()", $seeder);
        self::assertStringContainsString('$row->id !== $id || $row->sealed_bid_id !== $sealedBidId', $seeder);
        self::assertStringContainsString('$row->envelope !== $envelope', $seeder);
        self::assertStringContainsString('$this->json($row->evidence_ref) !== $reference', $seeder);
        self::assertStringContainsString('private function ensureSealedBidTeamMember', $seeder);
        self::assertStringContainsString("where('sealed_bid_id', \$sealedBidId)->where('cv_file_version_id', \$cvFileVersionId)->exists()", $seeder);
        self::assertStringContainsString('$row->company_id !== $companyId || (int) $row->bid_version !== 1', $seeder);
        self::assertStringContainsString('$row->name !== $name || $row->role !== $role', $seeder);
        self::assertStringContainsString('$row->cv_file_version_id !== $cvFileVersionId', $seeder);
        self::assertStringContainsString('(int) $row->cv_version !== 1', $seeder);
        self::assertStringContainsString("throw new RuntimeException('A deterministic Tender preview sealed team child conflicts with another record.')", $seeder);
        self::assertStringContainsString("\$file->media_type !== 'application/pdf'", $seeder);
        self::assertStringContainsString('$file->scope_company_id !== ($companyId === self::OWNER_COMPANY ? null : $companyId)', $seeder);
        self::assertStringContainsString('$file->scope_tender_id !== ($companyId === self::OWNER_COMPANY ? null : self::TENDER)', $seeder);
        self::assertStringContainsString('$file->scope_contract_id !== null', $seeder);
        self::assertStringContainsString('(int) $file->owning_business_version !== 1', $seeder);
        self::assertStringContainsString('$file->replaces_file_version_id !== null', $seeder);
    }

    public function test_addendum_source_chain_and_acknowledgement_are_exact_and_seed_reruns_reject_conflicts(): void
    {
        $seeder = file_get_contents(dirname(__DIR__, 3).'/database/seeders/LocalTenderModulePreviewSeeder.php');

        self::assertIsString($seeder);
        self::assertStringContainsString("\$clarification->status !== 'scope_change_pending'", $seeder);
        self::assertStringContainsString('$clarification->requester_customer_account_id !== self::CONTRACTOR_ACCOUNT', $seeder);
        self::assertStringContainsString('$response->clarification_id !== $clarificationId', $seeder);
        self::assertStringContainsString('(int) $response->response_version !== 1', $seeder);
        self::assertStringContainsString('$addendum->source_clarification_id !== $clarificationId', $seeder);
        self::assertStringContainsString('$addendum->source_response_id !== $responseId', $seeder);
        self::assertStringContainsString('(int) $addendum->source_response_version !== 1', $seeder);
        self::assertStringContainsString('private function ensureAddendumFileVersion', $seeder);
        self::assertStringContainsString("where('addendum_id', \$addendumId)->where('document_kind', 'specifications')", $seeder);
        self::assertStringContainsString('$row->file_version_id !== $fileVersionId', $seeder);
        self::assertStringContainsString('$this->json($row->source_ref) !== $sourceRef', $seeder);
        self::assertStringContainsString("'addendum_version' => 1, 'package_business_version' => 1", $seeder);
        self::assertStringContainsString('$acknowledgement->actor_customer_account_id !== self::QUALIFIED_CONTRACTOR_ACCOUNT', $seeder);
        self::assertStringContainsString('(int) $acknowledgement->addendum_version !== 1', $seeder);
        self::assertStringContainsString('(int) $acknowledgement->package_business_version !== 1', $seeder);
    }
}
