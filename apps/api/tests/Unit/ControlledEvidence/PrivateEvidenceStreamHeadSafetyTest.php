<?php

namespace Tests\Unit\ControlledEvidence;

use PHPUnit\Framework\TestCase;

final class PrivateEvidenceStreamHeadSafetyTest extends TestCase
{
    public function test_all_private_file_streams_close_head_responses_without_completion(): void
    {
        $controllers = [
            'Modules/ControlledEvidence/Http/Controllers/StreamScopedEvidenceFileVersionController.php',
            'Modules/Contracts/Http/Controllers/DownloadContractProgrammeSourceController.php',
            'Modules/Contracts/Http/Controllers/DownloadContractSiteHandoverAttachmentController.php',
            'Modules/Design/Http/Controllers/DownloadAssignedDesignTransmittalFileController.php',
            'Modules/Design/Http/Controllers/DownloadDesignConceptFileController.php',
            'Modules/Design/Http/Controllers/DownloadDesignDrawingRevisionEvidenceController.php',
            'Modules/Penalties/Http/Controllers/DownloadIssuedPenaltyRulesSourceController.php',
            'Modules/Payments/Http/Controllers/DownloadContractorIpcDisputeOptionEvidenceController.php',
            'Modules/Payments/Http/Controllers/DownloadIpcPaymentEvidenceController.php',
            'Modules/Payments/Http/Controllers/DownloadIpcQuantityDisputeEvidenceController.php',
            'Modules/Payments/Http/Controllers/DownloadQsClaimSourceEvidenceController.php',
            'Modules/Payments/Http/Controllers/DownloadReQsDecisionEvidenceController.php',
            'Modules/Projects/Http/Controllers/DownloadProjectDocumentVersionController.php',
            'Modules/Tender/Http/Controllers/DownloadIssuedTenderDocumentController.php',
            'Modules/Tender/Http/Controllers/DownloadOwnTenderBidDraftEvidenceController.php',
            'Modules/Tender/Http/Controllers/DownloadTenderBidTeamCvController.php',
            'Modules/Tender/Http/Controllers/DownloadTenderPrequalificationEvidenceController.php',
            'Modules/Tender/Http/Controllers/DownloadTenderTechnicalBidDocumentController.php',
            'Modules/Site/Http/Controllers/DownloadCurrentSiteFieldDrawingController.php',
            'Modules/Site/Http/Controllers/DownloadDailyProgressReportPhotoController.php',
            'Modules/Site/Http/Controllers/DownloadGradeCCorrectionEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadGradeDSiteNcrResponseEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadManualSiteNcrEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadSiteContractorDrawingDisputeEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadSiteContractorDrawingEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadSiteContractorDrawingSubmissionController.php',
            'Modules/Site/Http/Controllers/DownloadSiteInspectionEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadSiteMeetingActionEvidenceController.php',
            'Modules/Site/Http/Controllers/DownloadSiteRfiAttachmentController.php',
            'Modules/Site/Http/Controllers/DownloadSiteTeamMemberCvController.php',
        ];

        foreach ($controllers as $controller) {
            $source = file_get_contents(dirname(__DIR__, 3).'/app/'.$controller);

            self::assertIsString($source, $controller);
            self::assertStringContainsString('$headRequest = $request->isMethod(\'HEAD\')', $source, $controller);
            self::assertStringContainsString('if ($headRequest) {', $source, $controller);
            self::assertStringContainsString('fclose(', $source, $controller);
            self::assertStringContainsString('return;', $source, $controller);

            self::assertStringContainsString('if ($headRequest && is_resource(', $source, $controller);
            $immediateClose = strpos($source, 'if ($headRequest && is_resource(');
            $headGuard = strpos($source, 'if ($headRequest) {');
            $stream = strpos($source, 'fpassthru(');
            $responseCreate = strpos($source, 'response()->streamDownload(');
            if ($responseCreate === false) {
                $responseCreate = strpos($source, 'response()->stream(');
            }
            self::assertNotFalse($immediateClose, $controller);
            self::assertNotFalse($headGuard, $controller);
            self::assertNotFalse($stream, $controller);
            self::assertNotFalse($responseCreate, $controller);
            self::assertLessThan($responseCreate, $immediateClose, $controller.' must close HEAD before creating the response');
            self::assertLessThan($stream, $headGuard, $controller.' must close HEAD before reading bytes');
        }
    }
}
