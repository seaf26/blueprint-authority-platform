<?php

use App\Modules\Accounting\Http\AccountingController;
use App\Modules\BlockerHelp\Http\Controllers\BlockerHelpController;
use App\Modules\CompanyAttendance\Http\CompanyAttendanceController;
use App\Modules\CompanyLeave\Http\CompanyLeaveController;
use App\Modules\CompanyLoans\Http\CompanyLoanController;
use App\Modules\CompanyOvertime\Http\CompanyOvertimeController;
use App\Modules\CompanyPeople\Http\CompanyPeopleController;
use App\Modules\CompanyRates\Http\BoqRateSuggestionsController;
use App\Modules\CompanyRates\Http\CompanyRateLibraryController;
use App\Modules\CompanySubscriptions\Http\Controllers\ActivateCompanySubscriptionController;
use App\Modules\CompanySubscriptions\Http\Controllers\PaymobSubscriptionCallbackController;
use App\Modules\CompanySubscriptions\Http\Controllers\ReadCompanySubscriptionController;
use App\Modules\CompanySubscriptions\Http\Middleware\RequireCompanyMutationEntitlement;
use App\Modules\Contracts\Http\Controllers\ConfigureDraftContractSiteInspectionSlaController;
use App\Modules\Contracts\Http\Controllers\ContractCompletionController;
use App\Modules\Contracts\Http\Controllers\ContractDraftController;
use App\Modules\Contracts\Http\Controllers\ContractSigningController;
use App\Modules\Contracts\Http\Controllers\ContractTeamChatController;
use App\Modules\Contracts\Http\Controllers\CreateContractSiteHandoverController;
use App\Modules\Contracts\Http\Controllers\DownloadContractCompletionEvidenceController;
use App\Modules\Contracts\Http\Controllers\DownloadContractProgrammeSourceController;
use App\Modules\Contracts\Http\Controllers\DownloadContractSiteHandoverAttachmentController;
use App\Modules\Contracts\Http\Controllers\DownloadContractTermsController;
use App\Modules\Contracts\Http\Controllers\ExecutionConsultantAppointmentsController;
use App\Modules\Contracts\Http\Controllers\ListEligibleContractSiteHandoverSignersController;
use App\Modules\Contracts\Http\Controllers\ListMyContractsController;
use App\Modules\Contracts\Http\Controllers\ListScopedContractsController;
use App\Modules\Contracts\Http\Controllers\ListScopedFieldDocumentHistoryController;
use App\Modules\Contracts\Http\Controllers\ListScopedFieldDocumentsController;
use App\Modules\Contracts\Http\Controllers\ReadContractProgrammeController;
use App\Modules\Contracts\Http\Controllers\ReadContractSiteHandoverController;
use App\Modules\Contracts\Http\Controllers\ReadDraftContractSiteInspectionSlaConfigurationController;
use App\Modules\Contracts\Http\Controllers\ReadScopedContractController;
use App\Modules\Contracts\Http\Controllers\ReviewContractProgrammeController;
use App\Modules\Contracts\Http\Controllers\ReviseContractSiteHandoverController;
use App\Modules\Contracts\Http\Controllers\SaveContractProgrammeDraftController;
use App\Modules\Contracts\Http\Controllers\SignContractSiteHandoverController;
use App\Modules\Contracts\Http\Controllers\SubmitContractProgrammeController;
use App\Modules\Contracts\Http\Controllers\SubmitContractWeeklyProgressController;
use App\Modules\Contracts\Http\Controllers\UploadContractProgrammeSourceController;
use App\Modules\Contracts\Http\Controllers\UploadContractSiteHandoverAttachmentController;
use App\Modules\ControlledEvidence\Http\Controllers\StreamScopedEvidenceFileVersionController;
use App\Modules\DailyWorkers\Http\DailyWorkersController;
use App\Modules\Design\Http\Controllers\AssignDesignDisciplineLeadController;
use App\Modules\Design\Http\Controllers\AttachDesignRevisionEvidenceController;
use App\Modules\Design\Http\Controllers\CloseDesignCommentController;
use App\Modules\Design\Http\Controllers\CloseDesignDependencyController;
use App\Modules\Design\Http\Controllers\ConfigureDesignProjectConceptGateController;
use App\Modules\Design\Http\Controllers\ConfigureDesignProjectDrawingPrefixController;
use App\Modules\Design\Http\Controllers\ConfigureDesignProjectTransmittalReviewSlaController;
use App\Modules\Design\Http\Controllers\CreateDesignTransmittalController;
use App\Modules\Design\Http\Controllers\DecideDesignRevisionAsCeoController;
use App\Modules\Design\Http\Controllers\DesignApprovalLogController;
use App\Modules\Design\Http\Controllers\DesignConceptHistoryController;
use App\Modules\Design\Http\Controllers\DesignConsultantAppointmentsController;
use App\Modules\Design\Http\Controllers\DesignDisciplineCatalogController;
use App\Modules\Design\Http\Controllers\DesignDrawingManagementController;
use App\Modules\Design\Http\Controllers\DesignProgressMetricsController;
use App\Modules\Design\Http\Controllers\DesignProjectDisciplineRegisterController;
use App\Modules\Design\Http\Controllers\DesignSearchController;
use App\Modules\Design\Http\Controllers\DesignSiteNoteController;
use App\Modules\Design\Http\Controllers\DesignTeamWorkloadController;
use App\Modules\Design\Http\Controllers\DesignTenderReadinessController;
use App\Modules\Design\Http\Controllers\DesignTransmittalReceiptInboxController;
use App\Modules\Design\Http\Controllers\DesignTransmittalRegisterController;
use App\Modules\Design\Http\Controllers\DesignTransmittalReviewQueueController;
use App\Modules\Design\Http\Controllers\DisputeDesignCommentController;
use App\Modules\Design\Http\Controllers\DownloadAssignedDesignTransmittalFileController;
use App\Modules\Design\Http\Controllers\DownloadDesignConceptFileController;
use App\Modules\Design\Http\Controllers\DownloadDesignDrawingRevisionEvidenceController;
use App\Modules\Design\Http\Controllers\FreezeDesignDisciplineController;
use App\Modules\Design\Http\Controllers\IssueDesignTransmittalController;
use App\Modules\Design\Http\Controllers\ListDesignCeoDecisionQueueController;
use App\Modules\Design\Http\Controllers\ListDesignDependenciesController;
use App\Modules\Design\Http\Controllers\ListDesignDependencyResponsiblesController;
use App\Modules\Design\Http\Controllers\ListDesignDisciplineLeadCandidatesController;
use App\Modules\Design\Http\Controllers\ListDesignDrawingRevisionsBatchController;
use App\Modules\Design\Http\Controllers\ListDesignDrawingRevisionsController;
use App\Modules\Design\Http\Controllers\ListEligibleDesignReviewersController;
use App\Modules\Design\Http\Controllers\ListProjectDesignCommentsController;
use App\Modules\Design\Http\Controllers\ListProjectDesignDrawingsController;
use App\Modules\Design\Http\Controllers\OpenDesignDrawingRevisionViewerController;
use App\Modules\Design\Http\Controllers\RaiseDesignCommentController;
use App\Modules\Design\Http\Controllers\ReadDesignProjectConceptGateController;
use App\Modules\Design\Http\Controllers\ReadDesignProjectDrawingPrefixController;
use App\Modules\Design\Http\Controllers\ReceiveDesignTransmittalController;
use App\Modules\Design\Http\Controllers\RecordDesignConceptDecisionController;
use App\Modules\Design\Http\Controllers\RecordDesignDependencyController;
use App\Modules\Design\Http\Controllers\RecordDesignExportController;
use App\Modules\Design\Http\Controllers\RecordDesignTechnicalSignoffController;
use App\Modules\Design\Http\Controllers\RegisterDesignDrawingController;
use App\Modules\Design\Http\Controllers\ReserveDesignDrawingRevisionController;
use App\Modules\Design\Http\Controllers\ResolveDesignCommentController;
use App\Modules\Design\Http\Controllers\RespondToDesignCommentController;
use App\Modules\Design\Http\Controllers\ShowDesignCommentController;
use App\Modules\Design\Http\Controllers\SubmitDesignConceptController;
use App\Modules\Design\Http\Controllers\SubmitDesignDrawingController;
use App\Modules\Design\Http\Controllers\UnfreezeDesignDisciplineController;
use App\Modules\Design\Http\Controllers\UpdateDesignDrawingSheetDetailsController;
use App\Modules\Design\Http\Controllers\UploadDesignRevisionEvidenceController;
use App\Modules\Design\Http\Controllers\UploadDesignTransmittalCoverLetterController;
use App\Modules\Equipment\Http\EquipmentCareController;
use App\Modules\Equipment\Http\EquipmentController;
use App\Modules\Equipment\Http\EquipmentUseController;
use App\Modules\Foundation\Http\Controllers\HealthController;
use App\Modules\IdentityAccess\Http\Controllers\AccountActivationController;
use App\Modules\IdentityAccess\Http\Controllers\AccountSignatureController;
use App\Modules\IdentityAccess\Http\Controllers\BffAuthorizationTransactionController;
use App\Modules\IdentityAccess\Http\Controllers\BffSessionController;
use App\Modules\IdentityAccess\Http\Controllers\ChangeCurrentUserPasswordController;
use App\Modules\IdentityAccess\Http\Controllers\CompanyInvitationsController;
use App\Modules\IdentityAccess\Http\Controllers\CompanyProfileController;
use App\Modules\IdentityAccess\Http\Controllers\CompanyTeamController;
use App\Modules\IdentityAccess\Http\Controllers\CompanySetupController;
use App\Modules\IdentityAccess\Http\Controllers\ConsultantCompaniesController;
use App\Modules\IdentityAccess\Http\Controllers\CurrentCustomerController;
use App\Modules\IdentityAccess\Http\Controllers\CurrentPassportSessionController;
use App\Modules\IdentityAccess\Http\Controllers\DisplayPreferencesController;
use App\Modules\IdentityAccess\Http\Controllers\IssuePlatformTenderSetupAuthorityController;
use App\Modules\IdentityAccess\Http\Controllers\IssueScopedAccessGrantController;
use App\Modules\IdentityAccess\Http\Controllers\NarrowScopedAccessGrantController;
use App\Modules\IdentityAccess\Http\Controllers\ChangeScopedAccessGrantDisciplinesController;
use App\Modules\IdentityAccess\Http\Controllers\PasswordStatusController;
use App\Modules\IdentityAccess\Http\Controllers\PermittedProjectController;
use App\Modules\IdentityAccess\Http\Controllers\PermittedProjectListController;
use App\Modules\IdentityAccess\Http\Controllers\PlatformCompaniesController;
use App\Modules\IdentityAccess\Http\Controllers\ReadCurrentScopedAccessGrantsController;
use App\Modules\IdentityAccess\Http\Controllers\ReadManageableScopedAccessGrantsController;
use App\Modules\IdentityAccess\Http\Controllers\RevokePlatformTenderSetupAuthorityController;
use App\Modules\IdentityAccess\Http\Controllers\RevokeScopedAccessGrantController;
use App\Modules\IdentityAccess\Http\Controllers\TwoStepSettingsController;
use App\Modules\IdentityAccess\Http\Controllers\TwoStepSignInController;
use App\Modules\IdentityAccess\Http\Middleware\RequireBffSharedSecret;
use App\Modules\Payments\Http\Controllers\ApproveIpcOwnerInstructionController;
use App\Modules\Payments\Http\Controllers\CertifyIpcByResidentEngineerController;
use App\Modules\Payments\Http\Controllers\CertifyIpcQuantityController;
use App\Modules\Payments\Http\Controllers\ConfirmIpcPaymentReceiptController;
use App\Modules\Payments\Http\Controllers\ContractPaymentController;
use App\Modules\Payments\Http\Controllers\CreateVariationOrderController;
use App\Modules\Payments\Http\Controllers\DecideVariationOrderController;
use App\Modules\Payments\Http\Controllers\DiscardIpcClaimDraftController;
use App\Modules\Payments\Http\Controllers\DownloadContractorIpcDisputeOptionEvidenceController;
use App\Modules\Payments\Http\Controllers\DownloadIpcPaymentEvidenceController;
use App\Modules\Payments\Http\Controllers\DownloadIpcQuantityDisputeEvidenceController;
use App\Modules\Payments\Http\Controllers\DownloadQsClaimSourceEvidenceController;
use App\Modules\Payments\Http\Controllers\DownloadReQsDecisionEvidenceController;
use App\Modules\Payments\Http\Controllers\ListActorIpcQuantityDisputesController;
use App\Modules\Payments\Http\Controllers\ListIpcPaymentStatusHistoryController;
use App\Modules\Payments\Http\Controllers\ListIpcQsDecisionHistoryController;
use App\Modules\Payments\Http\Controllers\ListIpcReCertificationHistoryController;
use App\Modules\Payments\Http\Controllers\ListOwnerIpcDisputeHistoryController;
use App\Modules\Payments\Http\Controllers\ListOwnerIpcQuantityDisputesController;
use App\Modules\Payments\Http\Controllers\ListPendingOwnerIpcClaimsController;
use App\Modules\Payments\Http\Controllers\ListPendingOwnerIpcDisputesController;
use App\Modules\Payments\Http\Controllers\ListPendingQsIpcClaimsController;
use App\Modules\Payments\Http\Controllers\ListPendingReIpcClaimsController;
use App\Modules\Payments\Http\Controllers\ListVariationOrdersController;
use App\Modules\Payments\Http\Controllers\PaymentCertificateController;
use App\Modules\Payments\Http\Controllers\PaymentRuleChangeController;
use App\Modules\Payments\Http\Controllers\ReadContractorIpcClaimHistoryController;
use App\Modules\Payments\Http\Controllers\ReadIpcClaimDraftsController;
use App\Modules\Payments\Http\Controllers\ReadIpcClaimOptionsController;
use App\Modules\Payments\Http\Controllers\ReadIpcMoneyPreviewController;
use App\Modules\Payments\Http\Controllers\ReadIpcPaymentDueDateController;
use App\Modules\Payments\Http\Controllers\ReadIpcPaymentPositionController;
use App\Modules\Payments\Http\Controllers\RecordIpcPaymentInstallmentController;
use App\Modules\Payments\Http\Controllers\RecordIpcQuantityDisputeController;
use App\Modules\Payments\Http\Controllers\RecordOwnerIpcDisputeController;
use App\Modules\Payments\Http\Controllers\RecordOwnerIpcDisputeReReviewController;
use App\Modules\Payments\Http\Controllers\ReturnIpcToQuantitySurveyorController;
use App\Modules\Payments\Http\Controllers\ReviseVariationOrderController;
use App\Modules\Payments\Http\Controllers\SaveIpcClaimDraftController;
use App\Modules\Payments\Http\Controllers\SetIpcApprovedPayableController;
use App\Modules\Payments\Http\Controllers\SubmitIpcClaimController;
use App\Modules\Payments\Http\Controllers\UploadIpcPaymentEvidenceController;
use App\Modules\Payments\Http\Controllers\UploadIpcQuantityDecisionEvidenceController;
use App\Modules\Payments\Http\Controllers\VariationPaymentController;
use App\Modules\Penalties\Http\Controllers\DownloadIssuedPenaltyRulesSourceController;
use App\Modules\Penalties\Http\Controllers\ListConsultantSlaPenaltyCandidatesController;
use App\Modules\Penalties\Http\Controllers\ListMilestoneDateVarianceSourcesController;
use App\Modules\Penalties\Http\Controllers\ListNcrResponseDeadlineCandidatesController;
use App\Modules\Penalties\Http\Controllers\ListShopDrawingRejectionCandidatesController;
use App\Modules\ProjectNotifications\Http\Controllers\AccountNotificationsController;
use App\Modules\ProjectNotifications\Http\Controllers\DailyDigestPreferenceController;
use App\Modules\ProjectNotifications\Http\Controllers\ListProjectNotificationsController;
use App\Modules\ProjectNotifications\Http\Controllers\MarkAllProjectNotificationsReadController;
use App\Modules\ProjectNotifications\Http\Controllers\MarkProjectNotificationReadController;
use App\Modules\ProjectNotifications\Http\Controllers\OpenProjectNotificationController;
use App\Modules\ProjectNotifications\Http\Controllers\StreamProjectNotificationsController;
use App\Modules\Projects\Http\Controllers\CreateProjectController;
use App\Modules\Projects\Http\Controllers\DownloadProjectDocumentVersionController;
use App\Modules\Projects\Http\Controllers\ProjectActivityLogController;
use App\Modules\Projects\Http\Controllers\ProjectDocumentRegisterController;
use App\Modules\Projects\Http\Controllers\ProjectProfileController;
use App\Modules\Projects\Http\Controllers\RecordProjectExportController;
use App\Modules\Projects\Http\Controllers\SetProjectRegionalSettingsController;
use App\Modules\Projects\Http\Controllers\SetProjectUiLocaleController;
use App\Modules\Purchasing\Http\DeliveryController;
use App\Modules\Purchasing\Http\MaterialRequestController;
use App\Modules\Purchasing\Http\PriceRequestController;
use App\Modules\Purchasing\Http\PurchaseOrderController;
use App\Modules\Purchasing\Http\PurchasingController;
use App\Modules\Site\Http\Controllers\AnswerSiteRfiController;
use App\Modules\Site\Http\Controllers\ApproveSiteContractorDrawingController;
use App\Modules\Site\Http\Controllers\AskYourProjectController;
use App\Modules\Site\Http\Controllers\AssignSiteRfiController;
use App\Modules\Site\Http\Controllers\AssistantHelpersController;
use App\Modules\Site\Http\Controllers\ChangeManualSiteNcrDeadlineController;
use App\Modules\Site\Http\Controllers\ClaimSiteInspectionController;
use App\Modules\Site\Http\Controllers\CompleteSiteMeetingActionController;
use App\Modules\Site\Http\Controllers\ConcreteQuantityController;
use App\Modules\Site\Http\Controllers\ConfigureProjectSiteQualityAlertRuleController;
use App\Modules\Site\Http\Controllers\ContractRiskController;
use App\Modules\Site\Http\Controllers\ContractStaffTaskController;
use App\Modules\Site\Http\Controllers\DailyReportSheetController;
use App\Modules\Site\Http\Controllers\DownloadCurrentSiteFieldDrawingController;
use App\Modules\Site\Http\Controllers\DownloadDailyProgressReportPhotoController;
use App\Modules\Site\Http\Controllers\DownloadGradeCCorrectionEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadGradeDSiteNcrResponseEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadManualSiteNcrEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadSiteContractorDrawingDisputeEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadSiteContractorDrawingEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadSiteContractorDrawingSubmissionController;
use App\Modules\Site\Http\Controllers\DownloadSiteInspectionEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadSiteMeetingActionEvidenceController;
use App\Modules\Site\Http\Controllers\DownloadSiteRfiAttachmentController;
use App\Modules\Site\Http\Controllers\DownloadSiteTeamMemberCvController;
use App\Modules\Site\Http\Controllers\FieldDrawingMarkupController;
use App\Modules\Site\Http\Controllers\IssueSiteMeetingFollowUpController;
use App\Modules\Site\Http\Controllers\IssueSiteMeetingMinutesController;
use App\Modules\Site\Http\Controllers\ListConsultantSiteSlaBreachesController;
use App\Modules\Site\Http\Controllers\ListMyDailyProgressReportDraftsController;
use App\Modules\Site\Http\Controllers\ListMySiteInspectionRequestsController;
use App\Modules\Site\Http\Controllers\ListScopedDailyProgressReportsController;
use App\Modules\Site\Http\Controllers\ListScopedSiteMeetingMinutesController;
use App\Modules\Site\Http\Controllers\ListScopedSiteNcrsController;
use App\Modules\Site\Http\Controllers\ListSiteContractorDrawingEscalationsController;
use App\Modules\Site\Http\Controllers\ListSiteContractorDrawingHistoryController;
use App\Modules\Site\Http\Controllers\ListSiteContractorDrawingOptionsController;
use App\Modules\Site\Http\Controllers\ListSiteContractorDrawingReviewQueueController;
use App\Modules\Site\Http\Controllers\ListSiteGradeDisputeReceiptsController;
use App\Modules\Site\Http\Controllers\ListSiteInspectionQueueController;
use App\Modules\Site\Http\Controllers\ListSiteInspectionSubmissionOptionsController;
use App\Modules\Site\Http\Controllers\ListSiteNotificationsController;
use App\Modules\Site\Http\Controllers\ListSiteRfiHistoryController;
use App\Modules\Site\Http\Controllers\ListSiteRfiResponseOptionsController;
use App\Modules\Site\Http\Controllers\ListSiteRfiRoutingOptionsController;
use App\Modules\Site\Http\Controllers\ListSiteRfiSubmissionOptionsController;
use App\Modules\Site\Http\Controllers\ListSiteTeamChangesController;
use App\Modules\Site\Http\Controllers\MarkAllSiteNotificationsReadController;
use App\Modules\Site\Http\Controllers\MarkSiteNotificationReadController;
use App\Modules\Site\Http\Controllers\RaiseManualSiteNcrController;
use App\Modules\Site\Http\Controllers\ReadProjectSiteQualityDashboardController;
use App\Modules\Site\Http\Controllers\ReadScopedDailyProgressReportController;
use App\Modules\Site\Http\Controllers\ReadScopedSiteContractorDrawingController;
use App\Modules\Site\Http\Controllers\ReadScopedSiteInspectionController;
use App\Modules\Site\Http\Controllers\ReadScopedSiteMeetingMinutesController;
use App\Modules\Site\Http\Controllers\ReadScopedSiteRfiController;
use App\Modules\Site\Http\Controllers\ReadSiteGradeDisputeContextController;
use App\Modules\Site\Http\Controllers\ReadSiteGradeDisputeHistoryController;
use App\Modules\Site\Http\Controllers\ReadSiteInspectionCoordinationController;
use App\Modules\Site\Http\Controllers\ReassignSiteInspectionController;
use App\Modules\Site\Http\Controllers\RecordGradeCCorrectionController;
use App\Modules\Site\Http\Controllers\RecordSiteGradeDisputeActionController;
use App\Modules\Site\Http\Controllers\RecordSiteInspectionCoordinationController;
use App\Modules\Site\Http\Controllers\RecordSiteTeamMemberCommencementController;
use App\Modules\Site\Http\Controllers\RequestSiteTeamMemberChangeController;
use App\Modules\Site\Http\Controllers\RespondToGradeDSiteNcrController;
use App\Modules\Site\Http\Controllers\RespondToManualSiteNcrController;
use App\Modules\Site\Http\Controllers\ResubmitGradeCCorrectionController;
use App\Modules\Site\Http\Controllers\ReviewGradeDSiteNcrController;
use App\Modules\Site\Http\Controllers\ReviewManualSiteNcrController;
use App\Modules\Site\Http\Controllers\ReviewSiteTeamMemberChangeController;
use App\Modules\Site\Http\Controllers\ReviseDailyProgressReportController;
use App\Modules\Site\Http\Controllers\SendSiteInspectionController;
use App\Modules\Site\Http\Controllers\SiteAgentController;
use App\Modules\Site\Http\Controllers\SiteDailyReportAssistantController;
use App\Modules\Site\Http\Controllers\SiteFieldDrawingNotesController;
use App\Modules\Site\Http\Controllers\SiteFormController;
use App\Modules\Site\Http\Controllers\SiteInspectionAssistantController;
use App\Modules\Site\Http\Controllers\SiteIssueAssistantController;
use App\Modules\Site\Http\Controllers\SiteItpController;
use App\Modules\Site\Http\Controllers\SiteQualityMonthlyReportController;
use App\Modules\Site\Http\Controllers\SiteSavedOnSiteController;
use App\Modules\Site\Http\Controllers\SiteVoiceNoteController;
use App\Modules\Site\Http\Controllers\StreamSiteNotificationsController;
use App\Modules\Site\Http\Controllers\SubmitDailyProgressReportController;
use App\Modules\Site\Http\Controllers\SubmitSiteContractorDrawingController;
use App\Modules\Site\Http\Controllers\SubmitSiteContractorDrawingDisputeController;
use App\Modules\Site\Http\Controllers\SubmitSiteGradeDisputeController;
use App\Modules\Site\Http\Controllers\SubmitSiteInspectionController;
use App\Modules\Site\Http\Controllers\SubmitSiteRfiController;
use App\Modules\Site\Http\Controllers\SubmitSiteRfiReinspectionController;
use App\Modules\Site\Http\Controllers\UpdateSiteNotificationPreferencesController;
use App\Modules\Site\Http\Controllers\UploadClaimedInspectionPhotoController;
use App\Modules\Site\Http\Controllers\UploadDailyProgressReportPhotoController;
use App\Modules\Site\Http\Controllers\UploadGradeCCorrectionEvidenceController;
use App\Modules\Site\Http\Controllers\UploadGradeDSiteNcrResponseEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteContractorDrawingEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteInspectionEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteMeetingActionEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteNcrEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteRfiAnswerAttachmentController;
use App\Modules\Site\Http\Controllers\UploadSiteRfiQuestionAttachmentController;
use App\Modules\Site\Http\Controllers\UploadSiteSystemOutageEvidenceController;
use App\Modules\Site\Http\Controllers\UploadSiteTeamMemberCvController;
use App\Modules\Site\Http\Controllers\VerifySiteSystemOutageController;
use App\Modules\Stock\Http\StockController;
use App\Modules\Tender\Access\TenderAccessController;
use App\Modules\Tender\BoqSheet\TenderBoqComparisonController;
use App\Modules\Tender\BoqSheet\TenderBoqPricingController;
use App\Modules\Tender\BoqSheet\TenderBoqSheetController;
use App\Modules\Tender\BoqSheet\TenderBoqTitleController;
use App\Modules\Tender\BoqSheet\TenderSummaryController;
use App\Modules\Tender\Http\Controllers\AcknowledgeTenderAddendumController;
use App\Modules\Tender\Http\Controllers\ActivateTenderCriteriaVersionController;
use App\Modules\Tender\Http\Controllers\AmendTenderEvaluationCriteriaController;
use App\Modules\Tender\Http\Controllers\AnswerTenderClarificationController;
use App\Modules\Tender\Http\Controllers\CheckInTenderOpeningController;
use App\Modules\Tender\Http\Controllers\ConfigureTenderEvaluationController;
use App\Modules\Tender\Http\Controllers\ConfigureTenderOpeningController;
use App\Modules\Tender\Http\Controllers\CreateTenderCommitteeClarificationRequestController;
use App\Modules\Tender\Http\Controllers\CreateTenderCriteriaVersionController;
use App\Modules\Tender\Http\Controllers\CreateTenderWorkFieldController;
use App\Modules\Tender\Http\Controllers\DownloadIssuedTenderDocumentController;
use App\Modules\Tender\Http\Controllers\DownloadOwnTenderBidDraftEvidenceController;
use App\Modules\Tender\Http\Controllers\DownloadTenderBidTeamCvController;
use App\Modules\Tender\Http\Controllers\DownloadTenderPrequalificationEvidenceController;
use App\Modules\Tender\Http\Controllers\DownloadTenderTechnicalBidDocumentController;
use App\Modules\Tender\Http\Controllers\EvaluateTenderPrequalificationController;
use App\Modules\Tender\Http\Controllers\ExtendTenderDeadlineController;
use App\Modules\Tender\Http\Controllers\ExtendTenderQuestionDeadlineController;
use App\Modules\Tender\Http\Controllers\ListActiveTenderWorkFieldsController;
use App\Modules\Tender\Http\Controllers\ListMyTenderClarificationsToAnswerController;
use App\Modules\Tender\Http\Controllers\ListMyTenderEvaluationsController;
use App\Modules\Tender\Http\Controllers\ListMyTenderOpeningsController;
use App\Modules\Tender\Http\Controllers\ListMyTenderRegistrationsController;
use App\Modules\Tender\Http\Controllers\ListMyTenderTechnicalReviewsController;
use App\Modules\Tender\Http\Controllers\ListProjectTendersController;
use App\Modules\Tender\Http\Controllers\ListTenderClarificationsController;
use App\Modules\Tender\Http\Controllers\ListTenderOpportunitiesController;
use App\Modules\Tender\Http\Controllers\ListTenderSetupWorkFieldsController;
use App\Modules\Tender\Http\Controllers\OpenIssuedTenderDrawingViewerController;
use App\Modules\Tender\Http\Controllers\PublishTenderAddendumController;
use App\Modules\Tender\Http\Controllers\PublishTenderPackageController;
use App\Modules\Tender\Http\Controllers\ReadIssuedTenderDocumentsController;
use App\Modules\Tender\Http\Controllers\TenderBidRulesController;
use App\Modules\Tender\Http\Controllers\ReadMySealedTenderBidController;
use App\Modules\Tender\Http\Controllers\ReadMyTenderCommitteeClarificationsController;
use App\Modules\Tender\Http\Controllers\ReadTenderAddendumWorkspaceController;
use App\Modules\Tender\Http\Controllers\ReadTenderClarificationController;
use App\Modules\Tender\Http\Controllers\ReadTenderCommitteeClarificationHistoryController;
use App\Modules\Tender\Http\Controllers\ReadTenderEvaluationConfigurationWorkspaceController;
use App\Modules\Tender\Http\Controllers\ReadTenderEvaluationQueueController;
use App\Modules\Tender\Http\Controllers\ReadTenderOpeningWorkspaceController;
use App\Modules\Tender\Http\Controllers\ReadTenderPrequalificationController;
use App\Modules\Tender\Http\Controllers\ReadTenderSetupCriteriaVersionsController;
use App\Modules\Tender\Http\Controllers\ReadTenderStatusController;
use App\Modules\Tender\Http\Controllers\ReadTenderTechnicalAssessmentWorkspaceController;
use App\Modules\Tender\Http\Controllers\RecordTenderTechnicalAssessmentController;
use App\Modules\Tender\Http\Controllers\RegisterTenderInterestController;
use App\Modules\Tender\Http\Controllers\ReviewOpenedBidPricesController;
use App\Modules\Tender\Http\Controllers\ReviseSealedTenderBidController;
use App\Modules\Tender\Http\Controllers\SubmitSealedTenderBidController;
use App\Modules\Tender\Http\Controllers\SubmitTenderClarificationController;
use App\Modules\Tender\Http\Controllers\SubmitTenderCommitteeClarificationResponseController;
use App\Modules\Tender\Http\Controllers\SubmitTenderPrequalificationController;
use App\Modules\Tender\Http\Controllers\SummarisePrequalAnswersController;
use App\Modules\Tender\Http\Controllers\TenderAlternativeOptionsController;
use App\Modules\Tender\Http\Controllers\TenderOpeningAwardController;
use App\Modules\Tender\Http\Controllers\TenderPrequalificationQuestionnaireController;
use App\Modules\Tender\Http\Controllers\UpdateTenderWorkFieldController;
use App\Modules\Tender\Http\Controllers\UploadSealedTenderBidEvidenceController;
use App\Modules\Tender\Http\Controllers\UploadTenderPrequalificationEvidenceController;
use App\Modules\Tender\Http\Middleware\PrivateOpeningResponseHeaders;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('health', HealthController::class)->name('foundation.health');
    Route::post('billing/subscription/paymob/callback', PaymobSubscriptionCallbackController::class)
        ->name('company-subscriptions.paymob.callback');

    // Public, throttled onboarding steps: the caller proves possession of an emailed token.
    Route::middleware('throttle:onboarding')->group(function (): void {
        Route::post('invitations/accept', [AccountActivationController::class, 'accept'])->name('identity-access.invitations.accept');
        Route::post('auth/forgot-password', [AccountActivationController::class, 'forgot'])->name('identity-access.password.forgot');
        Route::post('auth/reset-password', [AccountActivationController::class, 'reset'])->name('identity-access.password.reset');
    });

    // Spec 349: the two sign-in steps have their own limits (per address and per account), see IdentityAccessServiceProvider.
    Route::middleware('throttle:sign-in')->group(function (): void {
        Route::post('auth/sign-in/start', [TwoStepSignInController::class, 'start'])->name('identity-access.sign-in.start');
        Route::post('auth/sign-in/verify', [TwoStepSignInController::class, 'verify'])->name('identity-access.sign-in.verify');
    });

    Route::middleware('auth:api')->group(function (): void {
        Route::get('platform/companies', [PlatformCompaniesController::class, 'index'])->name('identity-access.platform.companies.index');
        Route::post('platform/companies', [PlatformCompaniesController::class, 'store'])->name('identity-access.platform.companies.store');
        Route::post('platform/companies/{companyId}/subscription:activate', ActivateCompanySubscriptionController::class)
            ->whereUuid('companyId')->name('company-subscriptions.platform.activate');
        Route::get('tenders/{tenderId}/opening-session', [TenderOpeningAwardController::class, 'show'])
            ->whereUuid('tenderId')->name('tender.opening-session.show');
        Route::post('tenders/{tenderId}/opening-session', [TenderOpeningAwardController::class, 'open'])
            ->whereUuid('tenderId')->name('tender.opening-session.open');
        Route::get('tenders/{tenderId}/opening-session/bids/{bidId}/financial-offer', [TenderOpeningAwardController::class, 'price'])
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.opening-session.financial-offer');
        Route::post('tenders/{tenderId}/opening-session/minutes', [TenderOpeningAwardController::class, 'recordMinutes'])
            ->whereUuid('tenderId')->name('tender.opening-session.minutes.record');
        Route::post('tenders/{tenderId}/opening-session/minutes/{minutesId}/commands:confirm', [TenderOpeningAwardController::class, 'confirmMinutes'])
            ->whereUuid('tenderId')->whereUuid('minutesId')->name('tender.opening-session.minutes.confirm');
        Route::post('tenders/{tenderId}/opening-session/recommendation', [TenderOpeningAwardController::class, 'recommend'])
            ->whereUuid('tenderId')->name('tender.opening-session.recommendation.record');
        Route::post('tenders/{tenderId}/opening-session/recommendation/{recommendationId}/commands:answer', [TenderOpeningAwardController::class, 'answerRecommendation'])
            ->whereUuid('tenderId')->whereUuid('recommendationId')->name('tender.opening-session.recommendation.answer');
        Route::get('tenders/{tenderId}/letter-of-award', [TenderOpeningAwardController::class, 'letter'])
            ->whereUuid('tenderId')->name('tender.letter-of-award.show');
        Route::post('tenders/{tenderId}/letter-of-award', [TenderOpeningAwardController::class, 'award'])
            ->whereUuid('tenderId')->name('tender.letter-of-award.issue');
        Route::post('tenders/{tenderId}/letter-of-award/commands:respond', [TenderOpeningAwardController::class, 'respond'])
            ->whereUuid('tenderId')->name('tender.letter-of-award.respond');
        Route::post('tenders/{tenderId}/contract-draft', [ContractDraftController::class, 'create'])
            ->whereUuid('tenderId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.draft.create');
        Route::get('contracts/{contractId}/draft', [ContractDraftController::class, 'show'])
            ->whereUuid('contractId')->name('contracts.draft.show');
        Route::put('contracts/{contractId}/draft/boq', [ContractDraftController::class, 'setBoq'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.draft.boq.set');
        Route::put('contracts/{contractId}/draft/commercial-terms', [ContractDraftController::class, 'setTerms'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.draft.terms.set');
        Route::put('contracts/{contractId}/draft/payment-rules', [ContractDraftController::class, 'setPaymentRules'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.draft.payment-rules.set');
        Route::post('contracts/{contractId}/signatures', ContractSigningController::class)
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.signatures.record');
        // Informal and non-binding: not a Contract change, so it is not behind the subscription check.
        Route::get('contracts/{contractId}/team-chat', [ContractTeamChatController::class, 'read'])
            ->whereUuid('contractId')->name('contracts.team-chat.read');
        Route::post('contracts/{contractId}/team-chat/messages', [ContractTeamChatController::class, 'post'])
            ->whereUuid('contractId')->name('contracts.team-chat.messages.post');
        Route::get('contracts/{contractId}/team-chat/typing', [ContractTeamChatController::class, 'typing'])
            ->whereUuid('contractId')->middleware('throttle:120,1')->name('contracts.team-chat.typing.read');
        Route::post('contracts/{contractId}/team-chat/typing', [ContractTeamChatController::class, 'setTyping'])
            ->whereUuid('contractId')->middleware('throttle:60,1')->name('contracts.team-chat.typing.set');
        Route::get('contracts/{contractId}/payment-ipc-claims/{claimId}/money-preview', ReadIpcMoneyPreviewController::class)
            ->whereUuid('contractId')->whereUuid('claimId')->name('payments.ipc-money-preview');
        Route::get('consultant-companies', ConsultantCompaniesController::class)->name('identity-access.consultant-companies.index');
        Route::get('projects/{projectId}/design-appointments', [DesignConsultantAppointmentsController::class, 'index'])
            ->whereUuid('projectId')->name('design.appointments.index');
        Route::post('projects/{projectId}/design-appointments', [DesignConsultantAppointmentsController::class, 'store'])
            ->whereUuid('projectId')->name('design.appointments.store');
        Route::post('projects/{projectId}/design-appointments/{appointmentId}/commands:end', [DesignConsultantAppointmentsController::class, 'end'])
            ->whereUuid('projectId')->whereUuid('appointmentId')->name('design.appointments.end');
        Route::get('contracts/{contractId}/execution-appointments', [ExecutionConsultantAppointmentsController::class, 'index'])
            ->whereUuid('contractId')->name('contracts.execution-appointments.index');
        Route::post('contracts/{contractId}/execution-appointments', [ExecutionConsultantAppointmentsController::class, 'store'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.execution-appointments.store');
        Route::post('contracts/{contractId}/execution-appointments/{appointmentId}/commands:end', [ExecutionConsultantAppointmentsController::class, 'end'])
            ->whereUuid('contractId')->whereUuid('appointmentId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.execution-appointments.end');
        // Owner request 2026-12-08: each company keeps its own letterhead and logo for printed site forms.
        Route::get('company/profile', [CompanyProfileController::class, 'show'])->name('identity-access.company.profile.show');
        Route::put('company/profile', [CompanyProfileController::class, 'update'])
            ->middleware('throttle:30,1')->name('identity-access.company.profile.update');
        Route::post('company/profile/logo', [CompanyProfileController::class, 'uploadLogo'])
            ->middleware('throttle:10,1')->name('identity-access.company.profile.logo.upload');
        Route::post('company/profile/logo/commands:remove', [CompanyProfileController::class, 'removeLogo'])
            ->middleware('throttle:10,1')->name('identity-access.company.profile.logo.remove');
        // Spec 369 part 1: each company's own team (size and who does each job).
        Route::get('company/team', [CompanyTeamController::class, 'show'])->name('identity-access.company.team.show');
        Route::put('company/team', [CompanyTeamController::class, 'update'])
            ->middleware('throttle:30,1')->name('identity-access.company.team.update');
        // Owner request 2026-12-09: each company's private rate library, price build-ups and output check (spec 346)
        Route::get('company/rate-items', [CompanyRateLibraryController::class, 'items'])->name('company-rates.items.index');
        Route::get('company/work-categories', [CompanyRateLibraryController::class, 'categories'])->name('company-rates.categories.index');
        Route::post('company/work-categories', [CompanyRateLibraryController::class, 'storeCategory'])
            ->middleware('throttle:60,1')->name('company-rates.categories.store');
        Route::put('company/work-categories/{categoryId}', [CompanyRateLibraryController::class, 'updateCategory'])
            ->whereUuid('categoryId')->middleware('throttle:60,1')->name('company-rates.categories.update');
        Route::post('company/work-subcategories', [CompanyRateLibraryController::class, 'storeSubcategory'])
            ->middleware('throttle:60,1')->name('company-rates.subcategories.store');
        Route::put('company/work-subcategories/{subcategoryId}', [CompanyRateLibraryController::class, 'updateSubcategory'])
            ->whereUuid('subcategoryId')->middleware('throttle:60,1')->name('company-rates.subcategories.update');
        Route::post('company/rate-items/commands:move', [CompanyRateLibraryController::class, 'moveItems'])
            ->middleware('throttle:30,1')->name('company-rates.items.move');
        Route::post('company/rate-items/commands:import', [CompanyRateLibraryController::class, 'importItems'])
            ->middleware('throttle:30,1')->name('company-rates.items.import');
        Route::post('company/rate-items', [CompanyRateLibraryController::class, 'storeItem'])
            ->middleware('throttle:60,1')->name('company-rates.items.store');
        Route::get('company/rate-items/output-check', [CompanyRateLibraryController::class, 'outputCheck'])->name('company-rates.output-check');
        Route::put('company/rate-items/{itemId}', [CompanyRateLibraryController::class, 'updateItem'])
            ->whereUuid('itemId')->middleware('throttle:60,1')->name('company-rates.items.update');
        Route::post('company/rate-items/{itemId}/commands:remove', [CompanyRateLibraryController::class, 'removeItem'])
            ->whereUuid('itemId')->middleware('throttle:60,1')->name('company-rates.items.remove');
        Route::get('company/price-buildups', [CompanyRateLibraryController::class, 'buildups'])->name('company-rates.buildups.index');
        Route::post('company/price-buildups', [CompanyRateLibraryController::class, 'storeBuildup'])
            ->middleware('throttle:30,1')->name('company-rates.buildups.store');
        Route::get('company/price-buildups/{buildupId}', [CompanyRateLibraryController::class, 'buildup'])
            ->whereUuid('buildupId')->name('company-rates.buildups.show');
        Route::put('company/price-buildups/{buildupId}', [CompanyRateLibraryController::class, 'updateBuildup'])
            ->whereUuid('buildupId')->middleware('throttle:30,1')->name('company-rates.buildups.update');
        Route::post('company/price-buildups/{buildupId}/commands:remove', [CompanyRateLibraryController::class, 'removeBuildup'])
            ->whereUuid('buildupId')->middleware('throttle:30,1')->name('company-rates.buildups.remove');
        // Spec 364: a contractor company's private suppliers, buying rules and material requests.
        Route::get('company/purchasing', [PurchasingController::class, 'show'])->name('purchasing.company.show');
        Route::put('company/purchasing/rules', [PurchasingController::class, 'saveRules'])
            ->middleware('throttle:30,1')->name('purchasing.rules.update');
        Route::post('company/purchasing/suppliers', [PurchasingController::class, 'storeSupplier'])
            ->middleware('throttle:60,1')->name('purchasing.suppliers.store');
        Route::put('company/purchasing/suppliers/{supplierId}', [PurchasingController::class, 'updateSupplier'])
            ->whereUuid('supplierId')->middleware('throttle:60,1')->name('purchasing.suppliers.update');
        Route::get('contracts/{contractId}/material-requests', [MaterialRequestController::class, 'index'])
            ->whereUuid('contractId')->name('purchasing.material-requests.index');
        Route::post('contracts/{contractId}/material-requests', [MaterialRequestController::class, 'store'])
            ->whereUuid('contractId')->middleware('throttle:60,1')->name('purchasing.material-requests.store');
        Route::get('contracts/{contractId}/material-requests/library-items', [MaterialRequestController::class, 'libraryItems'])
            ->whereUuid('contractId')->name('purchasing.material-requests.library-items');
        Route::put('contracts/{contractId}/material-requests/boq-link', [MaterialRequestController::class, 'link'])
            ->whereUuid('contractId')->middleware('throttle:60,1')->name('purchasing.material-requests.boq-link');
        Route::put('contracts/{contractId}/material-requests/{requestId}', [MaterialRequestController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('requestId')->middleware('throttle:60,1')->name('purchasing.material-requests.update');
        Route::post('contracts/{contractId}/material-requests/{requestId}/commands:decide', [MaterialRequestController::class, 'decide'])
            ->whereUuid('contractId')->whereUuid('requestId')->middleware('throttle:60,1')->name('purchasing.material-requests.decide');
        Route::post('contracts/{contractId}/material-requests/{requestId}/commands:cancel', [MaterialRequestController::class, 'cancel'])
            ->whereUuid('contractId')->whereUuid('requestId')->middleware('throttle:60,1')->name('purchasing.material-requests.cancel');
        // Spec 364 parts 4 and 5: prices from suppliers. Directors and Buyers of the contractor company only.
        Route::get('contracts/{contractId}/price-requests', [PriceRequestController::class, 'index'])
            ->whereUuid('contractId')->name('purchasing.price-requests.index');
        Route::post('contracts/{contractId}/price-requests', [PriceRequestController::class, 'store'])
            ->whereUuid('contractId')->middleware('throttle:30,1')->name('purchasing.price-requests.store');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/commands:add-suppliers', [PriceRequestController::class, 'addSuppliers'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->middleware('throttle:30,1')->name('purchasing.price-requests.add-suppliers');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/commands:remind', [PriceRequestController::class, 'remind'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->middleware('throttle:30,1')->name('purchasing.price-requests.remind');
        Route::put('contracts/{contractId}/price-requests/{priceRequestId}/offers/{offerId}', [PriceRequestController::class, 'saveOffer'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->whereUuid('offerId')->middleware('throttle:60,1')->name('purchasing.price-requests.offers.update');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/offers/{offerId}/file', [PriceRequestController::class, 'attachFile'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->whereUuid('offerId')->middleware('throttle:30,1')->name('purchasing.price-requests.offers.file.store');
        Route::get('contracts/{contractId}/price-requests/{priceRequestId}/offers/{offerId}/file', [PriceRequestController::class, 'file'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->whereUuid('offerId')->name('purchasing.price-requests.offers.file.show');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/commands:choose', [PriceRequestController::class, 'choose'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->middleware('throttle:60,1')->name('purchasing.price-requests.choose');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/commands:decide', [PriceRequestController::class, 'decide'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->middleware('throttle:60,1')->name('purchasing.price-requests.decide');
        Route::post('contracts/{contractId}/price-requests/{priceRequestId}/commands:cancel', [PriceRequestController::class, 'cancel'])
            ->whereUuid('contractId')->whereUuid('priceRequestId')->middleware('throttle:60,1')->name('purchasing.price-requests.cancel');
        // Spec 382: purchase orders. Directors and Buyers of the contractor company only.
        Route::get('contracts/{contractId}/purchase-orders', [PurchaseOrderController::class, 'index'])
            ->whereUuid('contractId')->name('purchasing.orders.index');
        Route::post('contracts/{contractId}/purchase-orders', [PurchaseOrderController::class, 'store'])
            ->whereUuid('contractId')->middleware('throttle:30,1')->name('purchasing.orders.store');
        Route::put('contracts/{contractId}/purchase-orders/{orderId}', [PurchaseOrderController::class, 'revise'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:60,1')->name('purchasing.orders.update');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:decide', [PurchaseOrderController::class, 'decide'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:60,1')->name('purchasing.orders.decide');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:drop-change', [PurchaseOrderController::class, 'drop'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:60,1')->name('purchasing.orders.drop-change');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:send', [PurchaseOrderController::class, 'send'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:30,1')->name('purchasing.orders.send');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:email-again', [PurchaseOrderController::class, 'emailAgain'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:30,1')->name('purchasing.orders.email-again');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:cancel', [PurchaseOrderController::class, 'cancel'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:60,1')->name('purchasing.orders.cancel');
        Route::post('contracts/{contractId}/purchase-orders/{orderId}/commands:close', [PurchaseOrderController::class, 'close'])
            ->whereUuid('contractId')->whereUuid('orderId')->middleware('throttle:60,1')->name('purchasing.orders.close');
        // Spec 383: what arrived on those orders. The site's Storekeeper opens these too; no answer carries a price.
        Route::get('contracts/{contractId}/deliveries', [DeliveryController::class, 'index'])
            ->whereUuid('contractId')->name('purchasing.deliveries.index');
        Route::post('contracts/{contractId}/deliveries', [DeliveryController::class, 'store'])
            ->whereUuid('contractId')->middleware('throttle:60,1')->name('purchasing.deliveries.store');
        Route::post('contracts/{contractId}/deliveries/commands:attach', [DeliveryController::class, 'attach'])
            ->whereUuid('contractId')->middleware('throttle:60,1')->name('purchasing.deliveries.attach');
        Route::post('contracts/{contractId}/deliveries/{deliveryId}/photo', [DeliveryController::class, 'addPhoto'])
            ->whereUuid('contractId')->whereUuid('deliveryId')->middleware('throttle:30,1')->name('purchasing.deliveries.photo.store');
        Route::get('contracts/{contractId}/deliveries/{deliveryId}/photo', [DeliveryController::class, 'photo'])
            ->whereUuid('contractId')->whereUuid('deliveryId')->name('purchasing.deliveries.photo.show');
        Route::post('contracts/{contractId}/deliveries/{deliveryId}/lines/{deliveryLineId}/commands:ask-inspection', [DeliveryController::class, 'askInspection'])
            ->whereUuid('contractId')->whereUuid('deliveryId')->whereUuid('deliveryLineId')->middleware('throttle:30,1')->name('purchasing.deliveries.lines.ask-inspection');
        Route::post('contracts/{contractId}/deliveries/{deliveryId}/lines/{deliveryLineId}/commands:take-back', [DeliveryController::class, 'takeBack'])
            ->whereUuid('contractId')->whereUuid('deliveryId')->whereUuid('deliveryLineId')->middleware('throttle:60,1')->name('purchasing.deliveries.lines.take-back');
        // Spec 366: a contractor company's own stores. Nobody outside the company gets past StockAccess.
        Route::prefix('company/stock')->name('stock.')->group(function (): void {
            Route::get('/', [StockController::class, 'overview'])->name('overview');
            Route::get('stores/{storeId}', [StockController::class, 'store'])->whereUuid('storeId')->name('stores.show');
            Route::get('stores/{storeId}/materials/{materialId}/movements', [StockController::class, 'movements'])
                ->whereUuid(['storeId', 'materialId'])->name('movements.index');
            Route::get('planned-use', [StockController::class, 'planContracts'])->name('planned-use.index');
            Route::get('planned-use/{contractId}', [StockController::class, 'plannedUse'])->whereUuid('contractId')->name('planned-use.show');
            Route::get('receipts/{receiptId}/photo', [StockController::class, 'photo'])->whereUuid('receiptId')->name('receipts.photo.show');
            Route::get('waste/{wasteId}/photo', [StockController::class, 'wastePhoto'])->whereUuid('wasteId')->name('waste.photo.show');
            Route::middleware([RequireCompanyMutationEntitlement::class, 'throttle:120,1'])->group(function (): void {
                Route::post('stores', [StockController::class, 'openStore'])->name('stores.store');
                Route::put('stores/{storeId}', [StockController::class, 'changeStore'])->whereUuid('storeId')->name('stores.update');
                Route::post('materials', [StockController::class, 'addMaterial'])->name('materials.store');
                Route::put('materials/{materialId}', [StockController::class, 'changeMaterial'])->whereUuid('materialId')->name('materials.update');
                Route::post('stores/{storeId}/counts', [StockController::class, 'count'])->whereUuid('storeId')->name('counts.store');
                Route::put('stores/{storeId}/plans', [StockController::class, 'plan'])->whereUuid('storeId')->name('plans.update');
                Route::post('stores/{storeId}/receipts', [StockController::class, 'receive'])->whereUuid('storeId')->name('receipts.store');
                Route::post('receipts/{receiptId}/photo', [StockController::class, 'addPhoto'])->whereUuid('receiptId')->name('receipts.photo.store');
                Route::post('receipts/{receiptId}/commands:{step}', [StockController::class, 'receiptStep'])
                    ->whereUuid('receiptId')->whereIn('step', ['inspect', 'settle', 'take-back'])->name('receipts.step');
                Route::post('stores/{storeId}/issues', [StockController::class, 'createIssue'])->whereUuid('storeId')->name('issues.store');
                Route::post('issues/{issueId}/commands:{step}', [StockController::class, 'issueStep'])
                    ->whereUuid('issueId')->whereIn('step', ['hand-over', 'confirm', 'cancel', 'take-back'])->name('issues.step');
                // Spec 372: returns, moves between stores, counting and waste.
                Route::put('settings', [StockController::class, 'setLimit'])->name('settings.update');
                Route::post('stores/{storeId}/returns', [StockController::class, 'createReturn'])->whereUuid('storeId')->name('returns.store');
                Route::post('returns/{returnId}/commands:take-back', [StockController::class, 'takeBackReturn'])->whereUuid('returnId')->name('returns.take-back');
                Route::post('stores/{storeId}/moves', [StockController::class, 'sendMove'])->whereUuid('storeId')->name('moves.store');
                Route::post('moves/{moveId}/commands:{step}', [StockController::class, 'moveStep'])
                    ->whereUuid('moveId')->whereIn('step', ['receive', 'settle', 'approve', 'reopen', 'take-back'])->name('moves.step');
                Route::put('stores/{storeId}/levels', [StockController::class, 'setLevel'])->whereUuid('storeId')->name('levels.update');
                Route::post('stores/{storeId}/use-by-dates', [StockController::class, 'addUseByDate'])->whereUuid('storeId')->name('use-by-dates.store');
                Route::post('use-by-dates/{dateId}/commands:close', [StockController::class, 'closeUseByDate'])->whereUuid('dateId')->name('use-by-dates.close');
                Route::post('stores/{storeId}/move-requests', [StockController::class, 'askStore'])->whereUuid('storeId')->name('move-requests.store');
                Route::post('move-requests/{requestId}/commands:{step}', [StockController::class, 'moveRequestStep'])
                    ->whereUuid('requestId')->whereIn('step', ['decline', 'cancel'])->name('move-requests.step');
                Route::put('planned-use/{contractId}/links', [StockController::class, 'linkItem'])->whereUuid('contractId')->name('planned-use.links.update');
                Route::post('stores/{storeId}/use-questions', [StockController::class, 'askAboutUse'])->whereUuid('storeId')->name('use-questions.store');
                Route::post('use-questions/{questionId}/commands:{step}', [StockController::class, 'useQuestionStep'])
                    ->whereUuid('questionId')->whereIn('step', ['answer', 'withdraw'])->name('use-questions.step');
                Route::post('stores/{storeId}/stocktakes', [StockController::class, 'startStocktake'])->whereUuid('storeId')->name('stocktakes.store');
                Route::post('stocktakes/{countId}/commands:{step}', [StockController::class, 'stocktakeStep'])
                    ->whereUuid('countId')->whereIn('step', ['submit', 'explain', 'approve', 'recount', 'cancel'])->name('stocktakes.step');
                Route::post('stores/{storeId}/waste', [StockController::class, 'recordWaste'])->whereUuid('storeId')->name('waste.store');
                Route::post('waste/{wasteId}/photo', [StockController::class, 'addWastePhoto'])->whereUuid('wasteId')->name('waste.photo.store');
                Route::post('waste/{wasteId}/commands:{step}', [StockController::class, 'wasteStep'])
                    ->whereUuid('wasteId')->whereIn('step', ['approve', 'refuse', 'take-back'])->name('waste.step');
            });
        });
        // Spec 370: a contractor company's own books. Nobody outside the company gets past AccountingAccess.
        Route::prefix('company/accounting')->name('accounting.')->controller(AccountingController::class)->group(function (): void {
            Route::get('/', 'overview')->name('overview');
            Route::get('bills', 'bills')->name('bills.index');
            Route::get('bills/{billId}', 'bill')->whereUuid('billId')->name('bills.show');
            Route::get('money-due', 'moneyDue')->name('money-due.index');
            Route::get('petty-cash', 'pettyCash')->name('petty-cash.index');
            Route::get('costs', 'costs')->name('costs.index');
            Route::get('monthly-files', 'monthlyFiles')->name('monthly-files.index');
            Route::get('monthly-files/{fileId}', 'monthlyFile')->whereUuid('fileId')->name('monthly-files.show');
            Route::get('papers/{paperId}', 'paper')->whereUuid('paperId')->name('papers.show');
            Route::get('bank', 'bank')->name('bank.index');
            Route::middleware([RequireCompanyMutationEntitlement::class, 'throttle:120,1'])->group(function (): void {
                Route::post('commands:start', 'start')->name('start');
                Route::put('limit', 'setLimit')->name('limit.update');
                Route::post('accounts', 'addAccount')->name('accounts.store');
                Route::put('accounts/{accountId}', 'changeAccount')->whereUuid('accountId')->name('accounts.update');
                Route::post('accounts/commands:approve', 'approveList')->name('accounts.approve');
                Route::post('outside-projects', 'addOutsideProject')->name('outside-projects.store');
                Route::put('outside-projects/{projectId}', 'changeOutsideProject')->whereUuid('projectId')->name('outside-projects.update');
                Route::post('bills', 'saveBill')->name('bills.save');
                Route::post('bills/{billId}/commands:{step}', 'billStep')->whereUuid('billId')->whereIn('step', ['send', 'approve', 'send-back', 'cancel'])->name('bills.step');
                Route::post('bills/{billId}/payments', 'payBill')->whereUuid('billId')->name('bill-payments.store');
                Route::post('bill-payments/{paymentId}/commands:cancel', 'cancelPayment')->whereUuid('paymentId')->name('bill-payments.cancel');
                Route::put('certificates/{claimId}/parts', 'splitCertificate')->whereUuid('claimId')->name('certificates.parts.update');
                Route::post('outside-certificates', 'addOutsideCertificate')->name('outside-certificates.store');
                Route::post('outside-certificates/{certificateId}/receipts', 'receiveOutside')->whereUuid('certificateId')->name('outside-certificates.receipts.store');
                Route::post('outside-certificates/{certificateId}/commands:cancel', 'cancelOutside')->whereUuid('certificateId')->name('outside-certificates.cancel');
                Route::post('petty-cash', 'openFloat')->name('petty-cash.store');
                Route::put('petty-cash/{floatId}', 'changeFloat')->whereUuid('floatId')->name('petty-cash.update');
                Route::post('petty-cash/{floatId}/moves', 'addPetty')->whereUuid('floatId')->name('petty-cash.moves.store');
                Route::post('petty-moves/{moveId}/commands:{step}', 'decidePetty')->whereUuid('moveId')->whereIn('step', ['approve', 'refuse'])->name('petty-moves.step');
                Route::post('costs/{placeId}/budgets', 'proposeBudget')->whereUuid('placeId')->name('budgets.store');
                Route::post('budgets/{budgetId}/commands:{step}', 'decideBudget')->whereUuid('budgetId')->whereIn('step', ['approve', 'send-back'])->name('budgets.step');
                Route::post('monthly-files', 'makeMonthlyFile')->name('monthly-files.store');
                Route::post('monthly-files/{fileId}/commands:imported', 'monthlyFileImported')->whereUuid('fileId')->name('monthly-files.imported');
                // Spec 384: bank matching and cheques.
                Route::put('bank', 'startBank')->name('bank.update');
                Route::post('bank-statements', 'importStatement')->name('bank-statements.store');
                Route::post('bank-statements/commands:check', 'checkStatement')->name('bank-statements.check');
                Route::post('bank-statements/{statementId}/commands:accept', 'acceptPairs')->whereUuid('statementId')->name('bank-statements.accept');
                Route::post('bank-statements/{statementId}/commands:{step}', 'statementStep')->whereUuid('statementId')->whereIn('step', ['send', 'confirm', 'send-back', 'remove'])->name('bank-statements.step');
                Route::put('bank-lines/{lineId}', 'answerLine')->whereUuid('lineId')->name('bank-lines.update');
                Route::post('papers/{kind}/{ownerId}', 'addPaper')->whereIn('kind', ['bill', 'payment', 'petty'])->whereUuid('ownerId')->name('papers.store');
            });
        });
        // Spec 355: AI suggests rate-library items for BOQ lines (wording and units only).
        Route::get('company/price-buildups/{buildupId}/rate-suggestions', [BoqRateSuggestionsController::class, 'show'])
            ->whereUuid('buildupId')->name('company-rates.buildups.rate-suggestions.show');
        Route::post('company/price-buildups/{buildupId}/rate-suggestions', [BoqRateSuggestionsController::class, 'suggest'])
            ->whereUuid('buildupId')->middleware('throttle:20,1')->name('company-rates.buildups.rate-suggestions.create');
        // Spec 367: a contractor's own machines and their papers; the Resident Engineer reads only the shared papers.
        Route::get('company/equipment', [EquipmentController::class, 'index'])->name('equipment.index');
        Route::post('company/equipment', [EquipmentController::class, 'storeMachine'])
            ->middleware('throttle:60,1')->name('equipment.machines.store');
        Route::put('company/equipment/{machineId}', [EquipmentController::class, 'updateMachine'])
            ->whereUuid('machineId')->middleware('throttle:60,1')->name('equipment.machines.update');
        Route::post('company/equipment/{machineId}/papers', [EquipmentController::class, 'storePaper'])
            ->whereUuid('machineId')->middleware('throttle:30,1')->name('equipment.papers.store');
        Route::put('company/equipment-papers/{paperId}', [EquipmentController::class, 'updatePaper'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('equipment.papers.update');
        Route::post('company/equipment-papers/{paperId}/commands:remove', [EquipmentController::class, 'removePaper'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('equipment.papers.remove');
        Route::post('company/equipment-papers/{paperId}/commands:share', [EquipmentController::class, 'sharePaper'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('equipment.papers.share');
        Route::get('company/equipment-papers/{paperId}/content', [EquipmentController::class, 'paperContent'])
            ->whereUuid('paperId')->name('equipment.papers.content');
        Route::get('contracts/{contractId}/shared-equipment-papers', [EquipmentController::class, 'sharedIndex'])
            ->whereUuid('contractId')->name('equipment.shared-papers.index');
        Route::get('contracts/{contractId}/shared-equipment-papers/{paperId}/content', [EquipmentController::class, 'sharedContent'])
            ->whereUuid(['contractId', 'paperId'])->name('equipment.shared-papers.content');
        // Spec 375: bookings of the contractor's machines, and their daily hours, fuel and operator.
        Route::get('company/equipment-bookings', [EquipmentUseController::class, 'bookings'])->name('equipment.bookings.index');
        Route::post('company/equipment-bookings', [EquipmentUseController::class, 'ask'])
            ->middleware('throttle:60,1')->name('equipment.bookings.store');
        Route::post('company/equipment-bookings/{bookingId}/commands:approve', [EquipmentUseController::class, 'approve'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.approve');
        Route::post('company/equipment-bookings/{bookingId}/commands:refuse', [EquipmentUseController::class, 'refuse'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.refuse');
        Route::post('company/equipment-bookings/{bookingId}/commands:change-dates', [EquipmentUseController::class, 'changeDates'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.change-dates');
        Route::post('company/equipment-bookings/{bookingId}/commands:send', [EquipmentUseController::class, 'send'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.send');
        Route::post('company/equipment-bookings/{bookingId}/commands:cancel', [EquipmentUseController::class, 'cancel'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.cancel');
        Route::post('company/equipment-bookings/{bookingId}/commands:arrive', [EquipmentUseController::class, 'arrive'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.arrive');
        Route::post('company/equipment-bookings/{bookingId}/commands:return', [EquipmentUseController::class, 'giveBack'])
            ->whereUuid('bookingId')->middleware('throttle:60,1')->name('equipment.bookings.return');
        Route::get('company/equipment-moves/{moveId}/photo', [EquipmentUseController::class, 'photo'])
            ->whereUuid('moveId')->name('equipment.moves.photo');
        Route::get('company/equipment-hours', [EquipmentUseController::class, 'month'])->name('equipment.hours.index');
        Route::get('contracts/{contractId}/site/machines', [EquipmentUseController::class, 'site'])
            ->whereUuid('contractId')->name('equipment.site-machines.index');
        Route::get('contracts/{contractId}/site/daily-reports/{dailyReportId}/machine-hours', [EquipmentUseController::class, 'reportHours'])
            ->whereUuid(['contractId', 'dailyReportId'])->name('equipment.report-hours.show');
        Route::put('contracts/{contractId}/site/daily-reports/{dailyReportId}/machine-hours', [EquipmentUseController::class, 'saveReportHours'])
            ->whereUuid(['contractId', 'dailyReportId'])->middleware('throttle:60,1')->name('equipment.report-hours.update');
        // Spec 376: breakdowns and planned maintenance of the contractor's machines.
        Route::get('company/equipment-breakdowns', [EquipmentCareController::class, 'breakdowns'])->name('equipment.breakdowns.index');
        Route::post('company/equipment-breakdowns', [EquipmentCareController::class, 'report'])
            ->middleware('throttle:60,1')->name('equipment.breakdowns.store');
        Route::post('company/equipment-breakdowns/{breakdownId}/commands:plan', [EquipmentCareController::class, 'plan'])
            ->whereUuid('breakdownId')->middleware('throttle:60,1')->name('equipment.breakdowns.plan');
        Route::post('company/equipment-breakdowns/{breakdownId}/commands:replace', [EquipmentCareController::class, 'replace'])
            ->whereUuid('breakdownId')->middleware('throttle:60,1')->name('equipment.breakdowns.replace');
        Route::post('company/equipment-breakdowns/{breakdownId}/commands:fix', [EquipmentCareController::class, 'fix'])
            ->whereUuid('breakdownId')->middleware('throttle:60,1')->name('equipment.breakdowns.fix');
        Route::get('contracts/{contractId}/site/machine-breakdowns', [EquipmentCareController::class, 'siteBreakdowns'])
            ->whereUuid('contractId')->name('equipment.site-breakdowns.index');
        Route::get('company/equipment-files/{fileId}/content', [EquipmentCareController::class, 'file'])
            ->whereUuid('fileId')->name('equipment.files.content');
        Route::get('company/equipment-services', [EquipmentCareController::class, 'services'])->name('equipment.services.index');
        Route::put('company/equipment/{machineId}/service-plan', [EquipmentCareController::class, 'saveServicePlan'])
            ->whereUuid('machineId')->middleware('throttle:60,1')->name('equipment.service-plans.update');
        Route::post('company/equipment/{machineId}/meter-readings', [EquipmentCareController::class, 'readMeter'])
            ->whereUuid('machineId')->middleware('throttle:60,1')->name('equipment.meter-readings.store');
        Route::post('company/equipment/{machineId}/services', [EquipmentCareController::class, 'planService'])
            ->whereUuid('machineId')->middleware('throttle:60,1')->name('equipment.services.store');
        Route::post('company/equipment/{machineId}/service-records', [EquipmentCareController::class, 'recordService'])
            ->whereUuid('machineId')->middleware('throttle:60,1')->name('equipment.service-records.store');
        Route::post('company/equipment-services/{serviceId}/commands:change-day', [EquipmentCareController::class, 'changeService'])
            ->whereUuid('serviceId')->middleware('throttle:60,1')->name('equipment.services.change-day');
        Route::post('company/equipment-services/{serviceId}/commands:cancel', [EquipmentCareController::class, 'cancelService'])
            ->whereUuid('serviceId')->middleware('throttle:60,1')->name('equipment.services.cancel');
        // Spec 368: HR part 1. A company's own people and their papers; nothing here is readable by another company.
        Route::get('company/people', [CompanyPeopleController::class, 'index'])->name('company-people.index');
        Route::post('company/people', [CompanyPeopleController::class, 'store'])
            ->middleware('throttle:60,1')->name('company-people.store');
        Route::get('company/people/settings', [CompanyPeopleController::class, 'settings'])->name('company-people.settings.show');
        Route::put('company/people/settings', [CompanyPeopleController::class, 'updateSettings'])
            ->middleware('throttle:10,1')->name('company-people.settings.update');
        Route::get('company/people/{personId}', [CompanyPeopleController::class, 'show'])
            ->whereUuid('personId')->name('company-people.show');
        Route::put('company/people/{personId}', [CompanyPeopleController::class, 'update'])
            ->whereUuid('personId')->middleware('throttle:60,1')->name('company-people.update');
        Route::post('company/people/{personId}/papers', [CompanyPeopleController::class, 'storePaper'])
            ->whereUuid('personId')->middleware('throttle:30,1')->name('company-people.papers.store');
        Route::post('company/people/{personId}/corrections', [CompanyPeopleController::class, 'askCorrection'])
            ->whereUuid('personId')->middleware('throttle:10,1')->name('company-people.corrections.store');
        Route::put('company/people-papers/{paperId}', [CompanyPeopleController::class, 'updatePaper'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('company-people.papers.update');
        Route::post('company/people-papers/{paperId}/commands:remove', [CompanyPeopleController::class, 'removePaper'])
            ->whereUuid('paperId')->middleware('throttle:30,1')->name('company-people.papers.remove');
        Route::post('company/people-papers/{paperId}/commands:show-number', [CompanyPeopleController::class, 'showNumber'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('company-people.papers.show-number');
        Route::get('company/people-papers/{paperId}/content', [CompanyPeopleController::class, 'paperContent'])
            ->whereUuid('paperId')->middleware('throttle:60,1')->name('company-people.papers.content');
        Route::post('company/people-corrections/{correctionId}/commands:decide', [CompanyPeopleController::class, 'decideCorrection'])
            ->whereUuid('correctionId')->middleware('throttle:60,1')->name('company-people.corrections.decide');
        // Spec 371: HR part 2, attendance of the company's own people. No location, and nothing for another company.
        Route::prefix('company/attendance')->name('company-attendance.')->group(function (): void {
            Route::get('/', [CompanyAttendanceController::class, 'index'])->name('index');
            Route::post('commands:press', [CompanyAttendanceController::class, 'press'])->middleware('throttle:20,1')->name('press');
            Route::get('codes', [CompanyAttendanceController::class, 'codes'])->name('codes.index');
            Route::post('commands:import', [CompanyAttendanceController::class, 'import'])->middleware('throttle:30,1')->name('import');
            Route::get('people/{personId}/months/{month}', [CompanyAttendanceController::class, 'month'])
                ->whereUuid('personId')->where('month', '\d{4}-\d{2}')->name('months.show');
            Route::post('marks/{markId}/commands:give-reason', [CompanyAttendanceController::class, 'giveReason'])
                ->whereUuid('markId')->middleware('throttle:30,1')->name('marks.give-reason');
            Route::prefix('places/{placeId}/days/{day}')->where(['placeId' => 'office|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'day' => '\d{4}-\d{2}-\d{2}'])->group(function (): void {
                Route::get('/', [CompanyAttendanceController::class, 'showDay'])->name('days.show');
                Route::put('marks', [CompanyAttendanceController::class, 'mark'])->middleware('throttle:60,1')->name('days.mark');
                Route::post('commands:close', [CompanyAttendanceController::class, 'close'])->middleware('throttle:30,1')->name('days.close');
                Route::post('people/{personId}/commands:correct', [CompanyAttendanceController::class, 'correct'])
                    ->whereUuid('personId')->middleware('throttle:60,1')->name('days.correct');
            });
        });
        // Spec 373: HR part 3, a contractor's daily-paid workers. Days are counted and approved; no wage is paid.
        Route::prefix('company/workers')->name('company-workers.')->group(function (): void {
            Route::get('/', [DailyWorkersController::class, 'index'])->name('index');
            Route::post('trades', [DailyWorkersController::class, 'addTrade'])->middleware('throttle:30,1')->name('trades.store');
            Route::post('subcontractors', [DailyWorkersController::class, 'addSubcontractor'])->middleware('throttle:30,1')->name('subcontractors.store');
            Route::get('rates', [DailyWorkersController::class, 'rates'])->name('rates.index');
            Route::post('rates', [DailyWorkersController::class, 'suggestRate'])->middleware('throttle:60,1')->name('rates.store');
            Route::post('rates/{rateId}/commands:decide', [DailyWorkersController::class, 'decideRate'])
                ->whereUuid('rateId')->middleware('throttle:60,1')->name('rates.decide');
            Route::get('{workerId}', [DailyWorkersController::class, 'showWorker'])->whereUuid('workerId')->name('show');
            Route::put('{workerId}', [DailyWorkersController::class, 'updateWorker'])->whereUuid('workerId')->middleware('throttle:60,1')->name('update');
            Route::post('{workerId}/commands:show-number', [DailyWorkersController::class, 'showNumber'])
                ->whereUuid('workerId')->middleware('throttle:60,1')->name('show-number');
            Route::get('places/{placeId}/weeks/{day}', [DailyWorkersController::class, 'showWeek'])
                ->where(['placeId' => 'all|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', 'day' => '\d{4}-\d{2}-\d{2}'])->name('weeks.show');
            Route::prefix('places/{placeId}')->whereUuid('placeId')->group(function (): void {
                Route::post('workers', [DailyWorkersController::class, 'addWorker'])->middleware('throttle:60,1')->name('store');
                Route::post('commands:find', [DailyWorkersController::class, 'findWorkers'])->middleware('throttle:120,1')->name('find');
                Route::post('workers/{workerId}/commands:list', [DailyWorkersController::class, 'listWorker'])
                    ->whereUuid('workerId')->middleware('throttle:60,1')->name('list');
                Route::post('workers/{workerId}/commands:unlist', [DailyWorkersController::class, 'unlistWorker'])
                    ->whereUuid('workerId')->middleware('throttle:60,1')->name('unlist');
                Route::prefix('days/{day}')->where(['day' => '\d{4}-\d{2}-\d{2}'])->group(function (): void {
                    Route::get('/', [DailyWorkersController::class, 'showDay'])->name('days.show');
                    Route::put('ticks', [DailyWorkersController::class, 'saveTicks'])->middleware('throttle:60,1')->name('days.save');
                    Route::post('commands:approve', [DailyWorkersController::class, 'approve'])->middleware('throttle:30,1')->name('days.approve');
                    Route::post('commands:send-back', [DailyWorkersController::class, 'sendBack'])->middleware('throttle:30,1')->name('days.send-back');
                    Route::post('commands:reopen', [DailyWorkersController::class, 'reopen'])->middleware('throttle:30,1')->name('days.reopen');
                    Route::get('headcount', [DailyWorkersController::class, 'headcount'])->name('days.headcount');
                });
            });
        });
        // Spec 377: HR part 4, leave. The company's own types and days; reasons and papers are for HR and the person only.
        Route::prefix('company/leave')->name('company-leave.')->group(function (): void {
            Route::get('/', [CompanyLeaveController::class, 'index'])->name('index');
            Route::get('types', [CompanyLeaveController::class, 'types'])->name('types.index');
            Route::post('types', [CompanyLeaveController::class, 'enterType'])->middleware('throttle:30,1')->name('types.store');
            Route::post('types/versions/{versionId}/commands:decide', [CompanyLeaveController::class, 'decideType'])
                ->whereUuid('versionId')->middleware('throttle:30,1')->name('types.decide');
            Route::get('people', [CompanyLeaveController::class, 'people'])->name('people.index');
            Route::get('people/{personId}', [CompanyLeaveController::class, 'person'])->whereUuid('personId')->name('people.show');
            Route::post('people/{personId}/days', [CompanyLeaveController::class, 'changeDays'])->whereUuid('personId')->middleware('throttle:60,1')->name('people.days');
            Route::put('people/{personId}/manager', [CompanyLeaveController::class, 'chooseManager'])->whereUuid('personId')->middleware('throttle:60,1')->name('people.manager');
            Route::post('requests', [CompanyLeaveController::class, 'ask'])->middleware('throttle:30,1')->name('requests.store');
            Route::prefix('requests/{requestId}')->whereUuid('requestId')->group(function (): void {
                Route::get('/', [CompanyLeaveController::class, 'show'])->name('requests.show');
                Route::post('commands:agree', [CompanyLeaveController::class, 'agree'])->middleware('throttle:60,1')->name('requests.agree');
                Route::post('commands:refuse', [CompanyLeaveController::class, 'refuse'])->middleware('throttle:60,1')->name('requests.refuse');
                Route::post('commands:confirm', [CompanyLeaveController::class, 'confirm'])->middleware('throttle:60,1')->name('requests.confirm');
                Route::post('commands:withdraw', [CompanyLeaveController::class, 'withdraw'])->middleware('throttle:60,1')->name('requests.withdraw');
                Route::post('commands:cancel', [CompanyLeaveController::class, 'cancel'])->middleware('throttle:60,1')->name('requests.cancel');
                Route::post('commands:end-early', [CompanyLeaveController::class, 'endEarly'])->middleware('throttle:60,1')->name('requests.end-early');
                Route::get('paper', [CompanyLeaveController::class, 'paperContent'])->name('requests.paper.show');
                Route::post('paper', [CompanyLeaveController::class, 'storePaper'])->middleware('throttle:30,1')->name('requests.paper.store');
                Route::post('commands:remove-paper', [CompanyLeaveController::class, 'removePaper'])->middleware('throttle:30,1')->name('requests.paper.remove');
            });
        });
        // Spec 378: HR part 5, overtime. Hours only, by the company's own rules; no rate or limit comes from the app.
        Route::prefix('company/overtime')->name('company-overtime.')->group(function (): void {
            Route::get('/', [CompanyOvertimeController::class, 'index'])->name('index');
            Route::get('rules', [CompanyOvertimeController::class, 'rules'])->name('rules.index');
            Route::post('rules', [CompanyOvertimeController::class, 'enterRules'])->middleware('throttle:30,1')->name('rules.store');
            Route::post('rules/versions/{versionId}/commands:decide', [CompanyOvertimeController::class, 'decideRules'])
                ->whereUuid('versionId')->middleware('throttle:30,1')->name('rules.decide');
            Route::post('requests', [CompanyOvertimeController::class, 'ask'])->middleware('throttle:30,1')->name('requests.store');
            Route::prefix('requests/{requestId}')->whereUuid('requestId')->group(function (): void {
                Route::get('/', [CompanyOvertimeController::class, 'show'])->name('requests.show');
                Route::post('commands:agree', [CompanyOvertimeController::class, 'agree'])->middleware('throttle:60,1')->name('requests.agree');
                Route::post('commands:refuse', [CompanyOvertimeController::class, 'refuse'])->middleware('throttle:60,1')->name('requests.refuse');
                Route::post('commands:withdraw', [CompanyOvertimeController::class, 'withdraw'])->middleware('throttle:60,1')->name('requests.withdraw');
                Route::post('commands:call-off', [CompanyOvertimeController::class, 'callOff'])->middleware('throttle:60,1')->name('requests.call-off');
                Route::post('commands:answer-extra', [CompanyOvertimeController::class, 'answerExtra'])->middleware('throttle:60,1')->name('requests.answer-extra');
                Route::post('commands:send-back', [CompanyOvertimeController::class, 'sendBack'])->middleware('throttle:60,1')->name('requests.send-back');
            });
            Route::prefix('months/{month}')->where(['month' => '20[0-9]{2}-(0[1-9]|1[0-2])'])->group(function (): void {
                Route::get('/', [CompanyOvertimeController::class, 'month'])->name('months.show');
                Route::get('people/{personId}', [CompanyOvertimeController::class, 'personMonth'])->whereUuid('personId')->name('months.person');
                Route::post('people/{personId}/commands:check', [CompanyOvertimeController::class, 'checkMonth'])->whereUuid('personId')->middleware('throttle:120,1')->name('months.check');
                Route::post('people/{personId}/commands:reopen', [CompanyOvertimeController::class, 'reopenMonth'])->whereUuid('personId')->middleware('throttle:60,1')->name('months.reopen');
            });
        });
        // Spec 379: HR part 6, loans and advances. A record only: the app moves no money and suggests no legal limit.
        Route::prefix('company/loans')->name('company-loans.')->group(function (): void {
            Route::get('/', [CompanyLoanController::class, 'index'])->name('index');
            Route::get('rules', [CompanyLoanController::class, 'rules'])->name('rules.index');
            Route::post('rules', [CompanyLoanController::class, 'enterRules'])->middleware('throttle:30,1')->name('rules.store');
            Route::post('rules/versions/{versionId}/commands:decide', [CompanyLoanController::class, 'decideRules'])
                ->whereUuid('versionId')->middleware('throttle:30,1')->name('rules.decide');
            Route::post('requests', [CompanyLoanController::class, 'ask'])->middleware('throttle:30,1')->name('requests.store');
            Route::prefix('requests/{loanId}')->whereUuid('loanId')->group(function (): void {
                Route::get('/', [CompanyLoanController::class, 'show'])->name('requests.show');
                Route::post('commands:check', [CompanyLoanController::class, 'check'])->middleware('throttle:60,1')->name('requests.check');
                Route::post('commands:approve', [CompanyLoanController::class, 'approve'])->middleware('throttle:60,1')->name('requests.approve');
                Route::post('commands:refuse', [CompanyLoanController::class, 'refuse'])->middleware('throttle:60,1')->name('requests.refuse');
                Route::post('commands:send-back', [CompanyLoanController::class, 'sendBack'])->middleware('throttle:60,1')->name('requests.send-back');
                Route::post('commands:withdraw', [CompanyLoanController::class, 'withdraw'])->middleware('throttle:60,1')->name('requests.withdraw');
                Route::post('commands:pay', [CompanyLoanController::class, 'pay'])->middleware('throttle:60,1')->name('requests.pay');
                Route::post('commands:undo-paid', [CompanyLoanController::class, 'undoPaid'])->middleware('throttle:60,1')->name('requests.undo-paid');
                Route::post('commands:repay', [CompanyLoanController::class, 'repay'])->middleware('throttle:120,1')->name('requests.repay');
                Route::post('commands:take-out', [CompanyLoanController::class, 'takeOut'])->middleware('throttle:60,1')->name('requests.take-out');
            });
        });
        Route::get('contracts/{contractId}/letterhead', [CompanyProfileController::class, 'contractLetterhead'])
            ->whereUuid('contractId')->name('identity-access.contracts.letterhead');
        Route::get('company/members', [CompanyInvitationsController::class, 'members'])->name('identity-access.company.members');
        Route::get('company/role-assignment-options', [CompanyInvitationsController::class, 'roleAssignmentOptions'])->name('identity-access.company.role-assignment-options');
        Route::put('company/committee-ai-review', App\Modules\IdentityAccess\Http\Controllers\CommitteeAiReviewSettingController::class)
            ->middleware('throttle:20,1')->name('identity-access.company.committee-ai-review.update');
        Route::get('company/invitations', [CompanyInvitationsController::class, 'index'])->name('identity-access.invitations.index');
        Route::post('company/invitations', [CompanyInvitationsController::class, 'store'])->name('identity-access.invitations.store');
        Route::post('company/invitations/{invitationId}/commands:resend', [CompanyInvitationsController::class, 'resend'])
            ->whereUuid('invitationId')->name('identity-access.invitations.resend');
        Route::post('company/invitations/{invitationId}/commands:revoke', [CompanyInvitationsController::class, 'revoke'])
            ->whereUuid('invitationId')->name('identity-access.invitations.revoke');
        Route::get('access-grants', ReadManageableScopedAccessGrantsController::class)
            ->name('identity-access.scoped-access-grants.list-managed');
        Route::post('access-grants', IssueScopedAccessGrantController::class)
            ->name('identity-access.scoped-access-grants.issue');
        Route::patch('access-grants/{grantId}:narrow', NarrowScopedAccessGrantController::class)
            ->whereUuid('grantId')->name('identity-access.scoped-access-grants.narrow');
        Route::post('access-grants/{grantId}:disciplines', ChangeScopedAccessGrantDisciplinesController::class)
            ->whereUuid('grantId')->name('identity-access.scoped-access-grants.disciplines');
        Route::post('access-grants/{grantId}:revoke', RevokeScopedAccessGrantController::class)
            ->whereUuid('grantId')->name('identity-access.scoped-access-grants.revoke');
        Route::post('projects', CreateProjectController::class)->name('projects.create');
        Route::post('platform/tender-setup-authorities', IssuePlatformTenderSetupAuthorityController::class)
            ->name('identity-access.platform-tender-setup-authorities.issue');
        Route::post('platform/tender-setup-authorities/{grantId}:revoke', RevokePlatformTenderSetupAuthorityController::class)
            ->whereUuid('grantId')->name('identity-access.platform-tender-setup-authorities.revoke');
        Route::get('contracts/{contractId}/payment-ipc-claim-options', ReadIpcClaimOptionsController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.options');
        Route::get('contracts/{contractId}/payment-ipc-claim-drafts', ReadIpcClaimDraftsController::class)
            ->whereUuid('contractId')->name('payments.ipc-claim-drafts.list');
        Route::put('contracts/{contractId}/payment-ipc-claim-drafts/{workItemId}', SaveIpcClaimDraftController::class)
            ->whereUuid('contractId')->whereUuid('workItemId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claim-drafts.save');
        Route::post('contracts/{contractId}/payment-ipc-claim-drafts/{workItemId}/commands:discard', DiscardIpcClaimDraftController::class)
            ->whereUuid('contractId')->whereUuid('workItemId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claim-drafts.discard');
        Route::post('contracts/{contractId}/payment-ipc-claims', SubmitIpcClaimController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claims.submit');
        Route::get('contracts/{contractId}/variation-orders', ListVariationOrdersController::class)
            ->whereUuid('contractId')->name('payments.variation-orders.index');
        Route::post('contracts/{contractId}/variation-orders', CreateVariationOrderController::class)
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.variation-orders.create');
        Route::post('contracts/{contractId}/variation-orders/{variationOrderId}/commands:revise', ReviseVariationOrderController::class)
            ->whereUuid('contractId')->whereUuid('variationOrderId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.variation-orders.revise');
        Route::post('contracts/{contractId}/variation-orders/{variationOrderId}/commands:{decisionRole}', DecideVariationOrderController::class)
            ->whereUuid('contractId')->whereUuid('variationOrderId')->whereIn('decisionRole', ['re-scope', 'owner-value'])
            ->middleware(RequireCompanyMutationEntitlement::class)->name('payments.variation-orders.decide');
        Route::get('contracts/{contractId}/payment-ipc-claims/contractor-history', ReadContractorIpcClaimHistoryController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.contractor-history');
        Route::post('contracts/{contractId}/payment-ipc-claims/{claimId}/commands:qs-certify', CertifyIpcQuantityController::class)
            ->whereUuid('contractId')
            ->whereUuid('claimId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claims.qs-certify');
        Route::post('contracts/{contractId}/payment-ipc-quantity-disputes', [RecordIpcQuantityDisputeController::class, 'submit'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-quantity-disputes.submit');
        Route::get('contracts/{contractId}/payment-ipc-quantity-disputes', ListOwnerIpcQuantityDisputesController::class)
            ->whereUuid('contractId')->name('payments.ipc-quantity-disputes.owner-queue');
        Route::get('contracts/{contractId}/payment-ipc-quantity-disputes/{audience}-queue', ListActorIpcQuantityDisputesController::class)
            ->whereUuid('contractId')->whereIn('audience', ['contractor', 're'])->name('payments.ipc-quantity-disputes.actor-queue');
        Route::get('contracts/{contractId}/payment-ipc-quantity-disputes/{audience}/{disputeId}/evidence/{source}/{fileVersionId}', DownloadIpcQuantityDisputeEvidenceController::class)
            ->whereUuid('contractId')->whereIn('audience', ['re', 'owner'])->whereUuid('disputeId')->whereIn('source', ['contractor', 'qs', 're'])->whereUuid('fileVersionId')
            ->name('payments.ipc-quantity-disputes.evidence.download');
        Route::get('contracts/{contractId}/payment-ipc-quantity-disputes/contractor-options/{claimId}/lines/{lineId}/evidence/{source}/{fileVersionId}', DownloadContractorIpcDisputeOptionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('claimId')->whereUuid('lineId')->whereIn('source', ['contractor', 'qs'])->whereUuid('fileVersionId')
            ->name('payments.ipc-quantity-disputes.contractor-option-evidence.download');
        Route::post('contracts/{contractId}/payment-ipc-quantity-disputes/{disputeId}/re-review', [RecordIpcQuantityDisputeController::class, 'review'])
            ->whereUuid('contractId')->whereUuid('disputeId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-quantity-disputes.re-review');
        Route::post('contracts/{contractId}/payment-ipc-quantity-disputes/{disputeId}/escalate', [RecordIpcQuantityDisputeController::class, 'escalate'])
            ->whereUuid('contractId')->whereUuid('disputeId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-quantity-disputes.escalate');
        Route::post('contracts/{contractId}/payment-ipc-quantity-disputes/{disputeId}/resolve', [RecordIpcQuantityDisputeController::class, 'resolve'])
            ->whereUuid('contractId')->whereUuid('disputeId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-quantity-disputes.resolve');
        Route::post('contracts/{contractId}/payment-ipc-claims/{claimId}/lines/{lineId}/qs-evidence', [UploadIpcQuantityDecisionEvidenceController::class, 'qs'])
            ->whereUuid('contractId')->whereUuid('claimId')->whereUuid('lineId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-claims.qs-evidence.upload');
        Route::post('contracts/{contractId}/payment-ipc-quantity-disputes/{disputeId}/re-evidence', [UploadIpcQuantityDecisionEvidenceController::class, 're'])
            ->whereUuid('contractId')->whereUuid('disputeId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-quantity-disputes.re-evidence.upload');
        Route::get('contracts/{contractId}/payment-ipc-claims/qs-queue', ListPendingQsIpcClaimsController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.qs-queue');
        Route::get('contracts/{contractId}/payment-ipc-claims/qs-history', ListIpcQsDecisionHistoryController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.qs-history');
        Route::post('contracts/{contractId}/payment-ipc-claims/{claimId}/commands:re-certify', CertifyIpcByResidentEngineerController::class)
            ->whereUuid('contractId')
            ->whereUuid('claimId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claims.re-certify');
        Route::post('contracts/{contractId}/payment-ipc-claims/{claimId}/commands:return-to-qs', ReturnIpcToQuantitySurveyorController::class)
            ->whereUuid('contractId')->whereUuid('claimId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-claims.return-to-qs');
        Route::post('ipc-versions/{ipcVersionId}/commands/owner-approve', ApproveIpcOwnerInstructionController::class)
            ->whereUuid('ipcVersionId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc.owner-approve');
        Route::get('contracts/{contractId}/payment-ipc-claims/re-queue', ListPendingReIpcClaimsController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.re-queue');
        Route::get('contracts/{contractId}/payment-ipc-claims/{claimId}/lines/{lineId}/evidence/{fileVersionId}', DownloadReQsDecisionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('claimId')->whereUuid('lineId')->whereUuid('fileVersionId')
            ->name('payments.ipc-claims.qs-evidence.download');
        Route::get('contracts/{contractId}/payment-ipc-claims/qs-queue/{claimId}/lines/{lineId}/source-evidence/{fileVersionId}', DownloadQsClaimSourceEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('claimId')->whereUuid('lineId')->whereUuid('fileVersionId')
            ->name('payments.ipc-claims.contractor-source-evidence.download');
        Route::get('contracts/{contractId}/payment-ipc-claims/owner-queue/{claimId}/lines/{lineId}/evidence/{fileVersionId}', [DownloadReQsDecisionEvidenceController::class, 'owner'])
            ->whereUuid('contractId')->whereUuid('claimId')->whereUuid('lineId')->whereUuid('fileVersionId')
            ->name('payments.ipc-claims.owner-qs-evidence.download');
        Route::get('contracts/{contractId}/payment-ipc-claims/owner-queue', ListPendingOwnerIpcClaimsController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-claims.owner-queue');
        Route::get('contracts/{contractId}/payment-ipc-owner-disputes/re-queue', ListPendingOwnerIpcDisputesController::class)
            ->whereUuid('contractId')->name('payments.ipc-owner-disputes.re-queue');
        Route::get('contracts/{contractId}/payment-ipc-owner-disputes', ListOwnerIpcDisputeHistoryController::class)
            ->whereUuid('contractId')->name('payments.ipc-owner-disputes.index');
        Route::post('contracts/{contractId}/payment-ipc-claims/{claimId}/owner-dispute', RecordOwnerIpcDisputeController::class)
            ->whereUuid('contractId')->whereUuid('claimId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-owner-disputes.create');
        Route::post('contracts/{contractId}/payment-ipc-owner-disputes/{disputeId}/re-review', RecordOwnerIpcDisputeReReviewController::class)
            ->whereUuid('contractId')->whereUuid('disputeId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.ipc-owner-disputes.re-review');
        Route::get('contracts/{contractId}/payment-ipc-re-certification-history', ListIpcReCertificationHistoryController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-re-certification-history');
        Route::get('contracts/{contractId}/payment-ipc-status-history', ListIpcPaymentStatusHistoryController::class)
            ->whereUuid('contractId')
            ->name('payments.ipc-status-history');
        Route::post('contracts/{contractId}/ipc-versions/{ipcVersionId}/commands/record-verified-payment', RecordIpcPaymentInstallmentController::class)
            ->whereUuid('contractId')->whereUuid('ipcVersionId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-installments.record-verified-payment');
        Route::post('contracts/{contractId}/ipc-versions/{ipcVersionId}/commands/set-approved-payable', SetIpcApprovedPayableController::class)
            ->whereUuid('contractId')->whereUuid('ipcVersionId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-approved-payable.set');
        Route::post('contracts/{contractId}/ipc-versions/{ipcVersionId}/evidence/approved-payable', [UploadIpcPaymentEvidenceController::class, 'payable'])
            ->whereUuid('contractId')->whereUuid('ipcVersionId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-evidence.approved-payable.upload');
        Route::post('contracts/{contractId}/ipc-versions/{ipcVersionId}/evidence/payment-transfer', [UploadIpcPaymentEvidenceController::class, 'transfer'])
            ->whereUuid('contractId')->whereUuid('ipcVersionId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-evidence.payment-transfer.upload');
        Route::get('contracts/{contractId}/ipc-versions/{ipcVersionId}/evidence/{evidenceKind}/{fileVersionId}', DownloadIpcPaymentEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('ipcVersionId')->whereIn('evidenceKind', ['approved-payable', 'payment-transfer'])->whereUuid('fileVersionId')
            ->name('payments.ipc-evidence.download');
        Route::get('contracts/{contractId}/ipc-versions/{ipcVersionId}/payment-position', ReadIpcPaymentPositionController::class)
            ->whereUuid('contractId')->whereUuid('ipcVersionId')
            ->name('payments.ipc-payment-position.read');
        Route::get('contracts/{contractId}/ipc-versions/{ipcVersionId}/payment-due-date', ReadIpcPaymentDueDateController::class)
            ->whereUuid('contractId')->whereUuid('ipcVersionId')
            ->name('payments.ipc-payment-due-date.read');
        Route::get('contracts/{contractId}/payment-certificates', [PaymentCertificateController::class, 'index'])
            ->whereUuid('contractId')->name('payments.certificates.index');
        Route::get('contracts/{contractId}/payment-certificates/{claimId}', [PaymentCertificateController::class, 'show'])
            ->whereUuid('contractId')->whereUuid('claimId')->name('payments.certificates.show');
        Route::post('contracts/{contractId}/payment-certificates/{claimId}/commands:approve', [PaymentCertificateController::class, 'approve'])
            ->whereUuid('contractId')->whereUuid('claimId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.certificates.approve');
        Route::get('contracts/{contractId}/payment-variations', [VariationPaymentController::class, 'index'])
            ->whereUuid('contractId')->name('payments.variation-payments.index');
        Route::post('contracts/{contractId}/payment-variation-claims', [VariationPaymentController::class, 'claim'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.variation-payments.claim');
        foreach (['check' => 'check', 'certify' => 'certify', 'send-back' => 'sendBack'] as $command => $method) {
            Route::post('contracts/{contractId}/payment-variation-claims/{claimId}/commands:'.$command, [VariationPaymentController::class, $method])
                ->whereUuid('contractId')->whereUuid('claimId')->middleware(RequireCompanyMutationEntitlement::class)
                ->name('payments.variation-payments.'.$command);
        }
        Route::get('contracts/{contractId}/payment-rules', [PaymentRuleChangeController::class, 'show'])
            ->whereUuid('contractId')->name('payments.payment-rules.show');
        Route::post('contracts/{contractId}/payment-rules/commands:prepare', [PaymentRuleChangeController::class, 'prepare'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.payment-rules.prepare');
        foreach (['confirm', 'refuse', 'withdraw'] as $command) {
            Route::post('contracts/{contractId}/payment-rules/proposals/{proposalId}/commands:'.$command, [PaymentRuleChangeController::class, $command])
                ->whereUuid('contractId')->whereUuid('proposalId')->middleware(RequireCompanyMutationEntitlement::class)
                ->name('payments.payment-rules.'.$command);
        }
        Route::get('contracts/{contractId}/contract-payments', [ContractPaymentController::class, 'show'])
            ->whereUuid('contractId')->name('payments.contract-payments.show');
        Route::post('contracts/{contractId}/contract-payments/advance/commands:approve', [ContractPaymentController::class, 'approveAdvance'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.advance.approve');
        Route::post('contracts/{contractId}/contract-payments/retention/commands:approve', [ContractPaymentController::class, 'approveRetention'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.retention.approve');
        Route::post('contracts/{contractId}/contract-payments/settlements/commands:approve', [ContractPaymentController::class, 'approveSettlement'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.settlement.approve');
        Route::post('contracts/{contractId}/contract-payments/files', [ContractPaymentController::class, 'upload'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.files.upload');
        Route::get('contracts/{contractId}/contract-payments/files/{fileVersionId}/content', [ContractPaymentController::class, 'download'])
            ->whereUuid('contractId')->whereUuid('fileVersionId')->name('payments.contract-payments.files.download');
        Route::post('contracts/{contractId}/contract-payments/{paymentId}/transfers', [ContractPaymentController::class, 'recordTransfer'])
            ->whereUuid('contractId')->whereUuid('paymentId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.transfers.record');
        Route::post('contracts/{contractId}/contract-payments/transfers/{transferId}/commands:confirm-receipt', [ContractPaymentController::class, 'confirmReceipt'])
            ->whereUuid('contractId')->whereUuid('transferId')->middleware(RequireCompanyMutationEntitlement::class)->name('payments.contract-payments.receipt.confirm');
        Route::post('ipc-versions/{ipcVersionId}/commands/confirm-receipt', ConfirmIpcPaymentReceiptController::class)
            ->whereUuid('ipcVersionId')->middleware(RequireCompanyMutationEntitlement::class)
            ->name('payments.ipc-payment-receipt.confirm');
        Route::get('me', CurrentCustomerController::class)->name('identity-access.me');
        // Navbar bell, owner request 2026-12-16: what is new for me across my projects.
        Route::get('me/notifications', [AccountNotificationsController::class, 'index'])->name('me.notifications.index');
        Route::post('me/notifications/commands:read-all', [AccountNotificationsController::class, 'readAll'])
            ->middleware('throttle:60,1')->name('me.notifications.read-all');
        Route::post('me/notifications/{notificationId}/commands:read', [AccountNotificationsController::class, 'read'])
            ->whereUuid('notificationId')->middleware('throttle:120,1')->name('me.notifications.read');
        // Stitch daily digest; owner decision 2026-12-06: each person turns it on for themselves.
        Route::get('me/daily-digest', [DailyDigestPreferenceController::class, 'show'])->name('notifications.daily-digest.show');
        Route::put('me/daily-digest', [DailyDigestPreferenceController::class, 'update'])
            ->middleware('throttle:20,1')
            ->name('notifications.daily-digest.update');
        // Owner decision 2026-12-08: each person's dashboard look is saved to their account and follows them.
        Route::get('me/display-preferences', [DisplayPreferencesController::class, 'show'])->name('identity-access.me.display-preferences.show');
        Route::put('me/display-preferences', [DisplayPreferencesController::class, 'update'])
            ->middleware('throttle:60,1')
            ->name('identity-access.me.display-preferences.update');
        // Owner request 2026-12-09: each person keeps a transparent signature image that prints on the forms they act on.
        Route::get('me/signature', [AccountSignatureController::class, 'show'])->name('identity-access.me.signature.show');
        Route::put('me/signature', [AccountSignatureController::class, 'update'])
            ->middleware('throttle:20,1')->name('identity-access.me.signature.update');
        Route::post('me/signature/commands:remove', [AccountSignatureController::class, 'remove'])
            ->middleware('throttle:20,1')->name('identity-access.me.signature.remove');
        Route::get('me/access-grants', ReadCurrentScopedAccessGrantsController::class)
            ->name('identity-access.me.access-grants');
        Route::get('me/two-step', [TwoStepSettingsController::class, 'show'])->name('identity-access.me.two-step.show');
        Route::post('me/two-step/code', [TwoStepSettingsController::class, 'sendCode'])
            ->middleware('throttle:10,1')->name('identity-access.me.two-step.code');
        Route::put('me/two-step', [TwoStepSettingsController::class, 'updatePersonal'])
            ->middleware('throttle:10,1')->name('identity-access.me.two-step.update');
        Route::put('company/two-step', [TwoStepSettingsController::class, 'updateCompany'])
            ->middleware('throttle:10,1')->name('identity-access.company.two-step.update');
        Route::post('me/password', ChangeCurrentUserPasswordController::class)
            ->middleware('throttle:5,1')
            ->name('identity-access.me.password.update');
        Route::get('me/password-status', PasswordStatusController::class)
            ->name('identity-access.me.password-status');
        // Spec 362: a company created by a tender invitation email fills in its details after first sign-in.
        Route::get('me/company-setup', [CompanySetupController::class, 'show'])
            ->name('identity-access.me.company-setup.show');
        Route::post('me/company-setup/commands:finish', [CompanySetupController::class, 'finish'])
            ->middleware('throttle:10,1')->name('identity-access.me.company-setup.finish');
        Route::get('tenders/my-registrations', ListMyTenderRegistrationsController::class)->name('tender.prequalification.my-registrations');
        Route::get('tenders/opportunities', ListTenderOpportunitiesController::class)->name('tender.opportunities.index');
        Route::get('tenders/my-openings', ListMyTenderOpeningsController::class)
            ->middleware(PrivateOpeningResponseHeaders::class)->name('tender.opening.my-openings');
        Route::get('tender-work-fields', ListActiveTenderWorkFieldsController::class)->name('tender.work-fields.index');
        Route::get('tender-setup/work-fields', ListTenderSetupWorkFieldsController::class)->name('tender.setup.work-fields.index');
        Route::post('tender-work-fields', CreateTenderWorkFieldController::class)->name('tender.work-fields.create');
        Route::patch('tender-work-fields/{workFieldId}', UpdateTenderWorkFieldController::class)
            ->whereUuid('workFieldId')->name('tender.work-fields.update');
        Route::post('projects/{projectId}/tender-work-fields/{workFieldId}/criteria-versions', CreateTenderCriteriaVersionController::class)
            ->whereUuid('projectId')->whereUuid('workFieldId')->name('tender.criteria-versions.create');
        Route::get('projects/{projectId}/tender-work-fields/{workFieldId}/criteria-versions', ReadTenderSetupCriteriaVersionsController::class)
            ->whereUuid('projectId')->whereUuid('workFieldId')->name('tender.criteria-versions.index');
        Route::put('projects/{projectId}/tender-work-fields/{workFieldId}/criteria-active-version', ActivateTenderCriteriaVersionController::class)
            ->whereUuid('projectId')->whereUuid('workFieldId')->name('tender.criteria-versions.activate');
        Route::get('tenders/my-evaluation-tenders', ListMyTenderEvaluationsController::class)->name('tender.prequalification.my-evaluations');
        Route::get('tenders/my-technical-review-tenders', ListMyTenderTechnicalReviewsController::class)->name('tender.technical-review.index');
        // Owner request 2026-12-11 (UX plan): a way in for the consultant project director to answer bidder questions.
        Route::get('tenders/my-clarifications-to-answer', ListMyTenderClarificationsToAnswerController::class)->name('tender.clarifications.to-answer');
        // Owner request 2026-12-09: pre-qualification questions (spec 345)
        Route::get('tenders/{tenderId}/prequalification/questions', [TenderPrequalificationQuestionnaireController::class, 'questions'])
            ->whereUuid('tenderId')->name('tender.prequalification-questions.show');
        Route::put('tenders/{tenderId}/prequalification/questions', [TenderPrequalificationQuestionnaireController::class, 'setQuestions'])
            ->whereUuid('tenderId')->name('tender.prequalification-questions.update');
        Route::get('tenders/{tenderId}/prequalification/answers', [TenderPrequalificationQuestionnaireController::class, 'answers'])
            ->whereUuid('tenderId')->name('tender.prequalification-answers.show');
        Route::put('tenders/{tenderId}/prequalification/answers', [TenderPrequalificationQuestionnaireController::class, 'saveAnswers'])
            ->whereUuid('tenderId')->name('tender.prequalification-answers.update');
        Route::get('tenders/{tenderId}/prequalification/evaluation/answers', [TenderPrequalificationQuestionnaireController::class, 'evaluation'])
            ->whereUuid('tenderId')->name('tender.prequalification-answers.evaluation');
        // Spec 354: AI summary of one contractor's answers for the evaluator; not kept.
        Route::get('tenders/{tenderId}/prequalification/summary', [SummarisePrequalAnswersController::class, 'show'])
            ->whereUuid('tenderId')->name('tender.prequalification-summary.show');
        Route::post('tenders/{tenderId}/prequalification/summary', [SummarisePrequalAnswersController::class, 'summarise'])
            ->whereUuid('tenderId')->middleware('throttle:20,1')->name('tender.prequalification-summary.create');
        // End owner request 2026-12-09 pre-qualification questions
        Route::get('tenders/{tenderId}/prequalification/evaluation', ReadTenderEvaluationQueueController::class)
            ->whereUuid('tenderId')
            ->name('tender.prequalification.evaluation-queue');
        Route::get('tenders/{tenderId}/technical-review', ReadTenderTechnicalAssessmentWorkspaceController::class)
            ->whereUuid('tenderId')->name('tender.technical-review.show');
        Route::get('tenders/{tenderId}/evaluation-configuration', ReadTenderEvaluationConfigurationWorkspaceController::class)
            ->whereUuid('tenderId')->name('tender.evaluation.configuration-workspace');
        Route::post('tenders/{tenderId}/bids/{bidId}/technical-assessments', RecordTenderTechnicalAssessmentController::class)
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.technical-assessments.store');
        Route::post('tenders/{tenderId}/opening/configurations', ConfigureTenderOpeningController::class)
            ->whereUuid('tenderId')->middleware(PrivateOpeningResponseHeaders::class)
            ->name('tender.opening.configure');
        Route::post('tenders/{tenderId}/opening/attendance', CheckInTenderOpeningController::class)
            ->whereUuid('tenderId')->middleware(PrivateOpeningResponseHeaders::class)
            ->name('tender.opening.attendance');
        Route::get('tenders/{tenderId}/opening', ReadTenderOpeningWorkspaceController::class)
            ->whereUuid('tenderId')->middleware(PrivateOpeningResponseHeaders::class)
            ->name('tender.opening.workspace');
        // Owner request 2026-12-10: the project's Tender page.
        Route::get('projects/{projectId}/tenders', ListProjectTendersController::class)
            ->whereUuid('projectId')->name('tender.project-tenders.index');
        // Owner request 2026-12-17: the owner builds the BOQ sheet (مقايسة) in the app (spec 358 part 1).
        Route::get('contractor-companies', [TenderAccessController::class, 'contractorCompanies'])->name('tender.contractor-companies.index');
        Route::post('projects/{projectId}/tender-access-intents', [TenderAccessController::class, 'saveIntent'])
            ->whereUuid('projectId')->middleware('throttle:60,1')->name('tender.access-intents.store');
        Route::get('projects/{projectId}/tenders/{tenderId}/access', [TenderAccessController::class, 'show'])
            ->whereUuid(['projectId', 'tenderId'])->name('tender.access.show');
        Route::post('projects/{projectId}/tenders/{tenderId}/invitations', [TenderAccessController::class, 'invite'])
            ->whereUuid(['projectId', 'tenderId'])->middleware('throttle:60,1')->name('tender.invitations.store');
        Route::get('projects/{projectId}/boq-sheets', [TenderBoqSheetController::class, 'index'])
            ->whereUuid('projectId')->name('tender.boq-sheets.index');
        Route::post('projects/{projectId}/boq-sheets', [TenderBoqSheetController::class, 'store'])
            ->whereUuid('projectId')->middleware('throttle:60,1')->name('tender.boq-sheets.store');
        Route::get('projects/{projectId}/boq-sheets/{sheetId}', [TenderBoqSheetController::class, 'show'])
            ->whereUuid(['projectId', 'sheetId'])->name('tender.boq-sheets.show');
        Route::put('projects/{projectId}/boq-sheets/{sheetId}', [TenderBoqSheetController::class, 'update'])
            ->whereUuid(['projectId', 'sheetId'])->middleware('throttle:120,1')->name('tender.boq-sheets.update');
        Route::post('projects/{projectId}/boq-sheets/{sheetId}/commands:issue', [TenderBoqSheetController::class, 'issue'])
            ->whereUuid(['projectId', 'sheetId'])->middleware('throttle:30,1')->name('tender.boq-sheets.issue');
        Route::post('projects/{projectId}/boq-sheets/{sheetId}/commands:delete', [TenderBoqSheetController::class, 'delete'])
            ->whereUuid(['projectId', 'sheetId'])->middleware('throttle:30,1')->name('tender.boq-sheets.delete');
        Route::post('projects/{projectId}/boq-sheets/{sheetId}/commands:restore', [TenderBoqSheetController::class, 'restore'])
            ->whereUuid(['projectId', 'sheetId'])->middleware('throttle:30,1')->name('tender.boq-sheets.restore');
        // Spec 358 part 2: a bidder prices the tender's BOQ sheet privately, then seals it as the financial envelope.
        // Owner request 18 Dec: the issued BOQ's name on the contractor's "My tenders" cards.
        Route::get('tenders/{tenderId}/boq-title', TenderBoqTitleController::class)
            ->whereUuid('tenderId')->name('tender.boq-title.show');
        Route::get('tenders/{tenderId}/bid-rules', TenderBidRulesController::class)
            ->whereUuid('tenderId')->name('tender.bid-rules.show');
        // Owner request 19 Dec: what a contractor may read before registering interest (no lines, prices or files).
        Route::get('tenders/{tenderId}/summary', TenderSummaryController::class)
            ->whereUuid('tenderId')->name('tender.summary.show');
        Route::get('tenders/{tenderId}/my-bid/boq-prices', [TenderBoqPricingController::class, 'show'])
            ->whereUuid('tenderId')->name('tender.boq-prices.show');
        Route::put('tenders/{tenderId}/my-bid/boq-prices', [TenderBoqPricingController::class, 'update'])
            ->whereUuid('tenderId')->middleware('throttle:120,1')->name('tender.boq-prices.update');
        Route::post('tenders/{tenderId}/my-bid/boq-prices/commands:seal', [TenderBoqPricingController::class, 'seal'])
            ->whereUuid('tenderId')->middleware('throttle:20,1')->name('tender.boq-prices.seal');
        Route::get('tenders/{tenderId}/my-bid/boq-prices/library-matches', [TenderBoqPricingController::class, 'libraryMatches'])
            ->whereUuid('tenderId')->middleware('throttle:30,1')->name('tender.boq-prices.library-matches');
        Route::post('tenders/{tenderId}/my-bid/boq-prices/library-matches', [TenderBoqPricingController::class, 'libraryAssist'])
            ->whereUuid('tenderId')->middleware('throttle:10,1')->name('tender.boq-prices.library-assist');
        // Spec 358 part 3: totals for the committee, every line for the chair and the procurement manager.
        Route::get('tenders/{tenderId}/opening-session/boq-comparison', TenderBoqComparisonController::class)
            ->whereUuid('tenderId')->middleware('throttle:30,1')->name('tender.boq-comparison.show');
        // Spec 361: AI review of the opened prices for the chair, procurement manager and CEO; saved, every version kept.
        Route::get('tenders/{tenderId}/opening-session/price-review', [ReviewOpenedBidPricesController::class, 'show'])
            ->whereUuid('tenderId')->middleware('throttle:30,1')->name('tender.price-review.show');
        Route::post('tenders/{tenderId}/opening-session/price-review', [ReviewOpenedBidPricesController::class, 'write'])
            ->whereUuid('tenderId')->middleware('throttle:10,1')->name('tender.price-review.create');
        Route::get('tenders/{tenderId}/status', ReadTenderStatusController::class)
            ->whereUuid('tenderId')
            ->name('tender.status.show');
        Route::post('tenders/{tenderId}/prequalification/commands:evaluate', EvaluateTenderPrequalificationController::class)
            ->whereUuid('tenderId')
            ->name('tender.prequalification.evaluate');
        Route::post('session/logout', CurrentPassportSessionController::class)->name('identity-access.session.logout');
        Route::get('billing/subscription', ReadCompanySubscriptionController::class)->name('company-subscriptions.current');
        Route::get('projects', PermittedProjectListController::class)->name('identity-access.projects.index');
        Route::get('projects/{projectId}', PermittedProjectController::class)
            ->whereUuid('projectId')
            ->name('identity-access.projects.show');
        // Stitch S15: read-only activity log (owner decision 2026-12-06: owner sees all, others only their own company).
        Route::get('projects/{projectId}/activity', ProjectActivityLogController::class)
            ->whereUuid('projectId')
            ->name('projects.activity');
        // Owner decision 2026-12-06: each project-wide list download is recorded for the activity log.
        Route::post('projects/{projectId}/exports', RecordProjectExportController::class)
            ->whereUuid('projectId')
            ->name('projects.exports.record');
        Route::put('projects/{projectId}/settings/locale', SetProjectUiLocaleController::class)
            ->whereUuid('projectId')->name('projects.settings.locale');
        Route::put('projects/{projectId}/settings/regional', SetProjectRegionalSettingsController::class)
            ->whereUuid('projectId')->name('projects.settings.regional');
        // Stitch M1 project profile (type, location, budget envelope, site area, GFA); owner decision 2026-12-06.
        Route::get('projects/{projectId}/profile', [ProjectProfileController::class, 'show'])
            ->whereUuid('projectId')->name('projects.profile.show');
        Route::put('projects/{projectId}/profile', [ProjectProfileController::class, 'update'])
            ->whereUuid('projectId')->name('projects.profile.update');
        Route::get('projects/{projectId}/documents', [ProjectDocumentRegisterController::class, 'index'])
            ->whereUuid('projectId')->name('projects.documents.index');
        Route::get('projects/{projectId}/documents/{documentId}/versions/{businessVersion}/files/{fileVersionId}/content', DownloadProjectDocumentVersionController::class)
            ->whereUuid('projectId')->whereUuid('documentId')->whereNumber('businessVersion')->whereUuid('fileVersionId')
            ->name('projects.documents.content');
        Route::get('projects/{projectId}/evidence/{fileVersionId}/content', StreamScopedEvidenceFileVersionController::class)
            ->whereUuid('projectId')->whereUuid('fileVersionId')->name('controlled-evidence.exact-content');
        Route::post('projects/{projectId}/documents', [ProjectDocumentRegisterController::class, 'store'])
            ->whereUuid('projectId')->name('projects.documents.store');
        // Contracts awarded to the caller's company, each re-checked like a single read (Home project list for contractors).
        Route::get('contracts', ListMyContractsController::class)->name('contracts.mine');
        Route::get('contracts/{contractId}', ReadScopedContractController::class)
            ->whereUuid('contractId')
            ->name('contracts.show');
        Route::get('contracts/{contractId}/terms/content', DownloadContractTermsController::class)
            ->whereUuid('contractId')->name('contracts.terms.content');
        Route::get('contracts/{contractId}/completion-workspace', [ContractCompletionController::class, 'read'])
            ->whereUuid('contractId')->name('contracts.completion.read');
        Route::get('contracts/{contractId}/completion/evidence/{fileVersionId}/content', DownloadContractCompletionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('fileVersionId')->name('contracts.completion.evidence.content');
        Route::put('contracts/{contractId}/completion', [ContractCompletionController::class, 'configure'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.completion.configure');
        Route::post('contracts/{contractId}/completion-certificates', [ContractCompletionController::class, 'issueCertificate'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.completion-certificates.issue');
        Route::post('contracts/{contractId}/completion-certificates/{certificateId}/commands:countersign', [ContractCompletionController::class, 'countersignCertificate'])
            ->whereUuid('contractId')->whereUuid('certificateId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.completion-certificates.countersign');
        Route::post('contracts/{contractId}/defects', [ContractCompletionController::class, 'reportDefect'])
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.defects.report');
        Route::post('contracts/{contractId}/defects/{defectId}/commands:record-correction', [ContractCompletionController::class, 'recordCorrection'])
            ->whereUuid('contractId')->whereUuid('defectId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.defects.correction');
        Route::post('contracts/{contractId}/defects/{defectId}/commands:decide-closure', [ContractCompletionController::class, 'decideClosure'])
            ->whereUuid('contractId')->whereUuid('defectId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.defects.closure-decision');
        Route::get('contracts/{contractId}/programme', ReadContractProgrammeController::class)
            ->whereUuid('contractId')->name('contracts.programme.show');
        Route::post('contracts/{contractId}/programme/drafts', SaveContractProgrammeDraftController::class)
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.programme.drafts.save');
        Route::post('contracts/{contractId}/programme/{programmeId}/commands:submit', SubmitContractProgrammeController::class)
            ->whereUuid('contractId')->whereUuid('programmeId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.programme.submit');
        Route::post('contracts/{contractId}/programme/{programmeId}/commands:review', ReviewContractProgrammeController::class)
            ->whereUuid('contractId')->whereUuid('programmeId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.programme.review');
        Route::post('contracts/{contractId}/programme/{programmeId}/versions/{version}/source-file', UploadContractProgrammeSourceController::class)
            ->whereUuid('contractId')->whereUuid('programmeId')->whereNumber('version')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.programme.source.upload');
        Route::get('contracts/{contractId}/programme/{programmeId}/versions/{version}/source-file/{fileVersionId}', DownloadContractProgrammeSourceController::class)
            ->whereUuid('contractId')->whereUuid('programmeId')->whereNumber('version')->whereUuid('fileVersionId')->name('contracts.programme.source.download');
        Route::post('contracts/{contractId}/weekly-progress', SubmitContractWeeklyProgressController::class)
            ->whereUuid('contractId')->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.weekly-progress.submit');
        Route::get('contracts/{contractId}/draft-site-inspection-sla-configuration', ReadDraftContractSiteInspectionSlaConfigurationController::class)
            ->whereUuid('contractId')
            ->name('contracts.site-inspection-sla.configuration');
        Route::post('contracts/{contractId}/commands:configure-site-inspection-sla', ConfigureDraftContractSiteInspectionSlaController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('contracts.site-inspection-sla.configure');
        Route::get('projects/{projectId}/contracts', ListScopedContractsController::class)
            ->whereUuid('projectId')
            ->name('contracts.index');
        Route::get('contracts/{contractId}/site-handover', ReadContractSiteHandoverController::class)
            ->whereUuid('contractId')
            ->name('contracts.site-handover.show');
        Route::get('contracts/{contractId}/site-handovers/{handoverId}/versions/{businessVersion}/attachments/{fileVersionId}/content', DownloadContractSiteHandoverAttachmentController::class)
            ->whereUuid('contractId')
            ->whereUuid('handoverId')
            ->whereNumber('businessVersion')
            ->whereUuid('fileVersionId')
            ->name('contracts.site-handovers.attachments.content');
        Route::get('contracts/{contractId}/field-documents', ListScopedFieldDocumentsController::class)
            ->whereUuid('contractId')
            ->name('contracts.field-documents.index');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/content', DownloadCurrentSiteFieldDrawingController::class)
            ->whereUuid('contractId')
            ->whereUuid('shopDrawingId')
            ->name('site.field-documents.content');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/site-notes', [SiteFieldDrawingNotesController::class, 'index'])
            ->whereUuid('contractId')
            ->whereUuid('shopDrawingId')
            ->name('site.field-documents.site-notes.index');
        Route::post('contracts/{contractId}/field-documents/{shopDrawingId}/site-notes', [SiteFieldDrawingNotesController::class, 'store'])
            ->whereUuid('contractId')
            ->whereUuid('shopDrawingId')
            ->name('site.field-documents.site-notes.store');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/markups', [FieldDrawingMarkupController::class, 'index'])
            ->whereUuid('contractId')->whereUuid('shopDrawingId')
            ->name('site.field-documents.markups.index');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/compare-sources', [FieldDrawingMarkupController::class, 'compareSources'])
            ->whereUuid(['contractId', 'shopDrawingId'])
            ->middleware('throttle:120,1')->name('site.field-documents.compare-sources');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/compare-sources/{kind}/{sourceId}/content', [FieldDrawingMarkupController::class, 'compareSourceContent'])
            ->whereUuid(['contractId', 'shopDrawingId', 'sourceId'])->whereIn('kind', ['earlier', 'design'])
            ->middleware('throttle:120,1')->name('site.field-documents.compare-sources.content');
        Route::get('contracts/{contractId}/field-documents/{shopDrawingId}/raise-options', [FieldDrawingMarkupController::class, 'raiseOptions'])
            ->whereUuid(['contractId', 'shopDrawingId'])
            ->middleware('throttle:120,1')->name('site.field-documents.raise-options');
        Route::post('contracts/{contractId}/field-documents/{shopDrawingId}/markups', [FieldDrawingMarkupController::class, 'store'])
            ->whereUuid('contractId')->whereUuid('shopDrawingId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:60,1'])->name('site.field-documents.markups.store');
        Route::put('contracts/{contractId}/field-documents/{shopDrawingId}/markups/{markupId}', [FieldDrawingMarkupController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('shopDrawingId')->whereUuid('markupId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:120,1'])->name('site.field-documents.markups.update');
        Route::post('contracts/{contractId}/field-documents/{shopDrawingId}/markups/{markupId}/commands/share', [FieldDrawingMarkupController::class, 'share'])
            ->whereUuid('contractId')->whereUuid('shopDrawingId')->whereUuid('markupId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:60,1'])->name('site.field-documents.markups.share');
        Route::post('contracts/{contractId}/field-documents/{shopDrawingId}/markups/{markupId}/commands/discard', [FieldDrawingMarkupController::class, 'discard'])
            ->whereUuid('contractId')->whereUuid('shopDrawingId')->whereUuid('markupId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:60,1'])->name('site.field-documents.markups.discard');
        Route::post('contracts/{contractId}/field-documents/{shopDrawingId}/site-notes/{noteId}/commands/withdraw', [SiteFieldDrawingNotesController::class, 'withdraw'])
            ->whereUuid('contractId')
            ->whereUuid('shopDrawingId')
            ->whereUuid('noteId')
            ->name('site.field-documents.site-notes.withdraw');
        Route::get('contracts/{contractId}/field-documents/history', ListScopedFieldDocumentHistoryController::class)
            ->whereUuid('contractId')
            ->name('contracts.field-documents.history');
        Route::get('contracts/{contractId}/site/inspections/queue', ListSiteInspectionQueueController::class)
            ->whereUuid('contractId')
            ->name('site.inspections.queue');
        Route::get('projects/{projectId}/site/inspection-coordination', ReadSiteInspectionCoordinationController::class)
            ->whereUuid('projectId')
            ->name('site.inspection-coordination.index');
        Route::get('projects/{projectId}/site/quality-dashboard', ReadProjectSiteQualityDashboardController::class)
            ->whereUuid('projectId')
            ->name('site.quality-dashboard.index');
        Route::post('projects/{projectId}/site/quality-alert-rules', ConfigureProjectSiteQualityAlertRuleController::class)
            ->whereUuid('projectId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.quality-alert-rules.configure');
        Route::post('projects/{projectId}/site/inspection-coordination', RecordSiteInspectionCoordinationController::class)
            ->whereUuid('projectId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.inspection-coordination.record');
        Route::get('contracts/{contractId}/site/consultant-sla/breaches', ListConsultantSiteSlaBreachesController::class)
            ->whereUuid('contractId')
            ->name('site.consultant-sla.breaches');
        Route::get('contracts/{contractId}/penalties/consultant-sla-candidates', ListConsultantSlaPenaltyCandidatesController::class)
            ->whereUuid('contractId')
            ->name('penalties.consultant-sla-candidates');
        Route::get('contracts/{contractId}/penalties/rules/{fileVersionId}/content', DownloadIssuedPenaltyRulesSourceController::class)
            ->whereUuid('contractId')->whereUuid('fileVersionId')
            ->name('penalties.rules-source.download');
        Route::get('contracts/{contractId}/penalties/ncr-response-deadline-candidates', ListNcrResponseDeadlineCandidatesController::class)
            ->whereUuid('contractId')
            ->name('penalties.ncr-response-deadline-candidates');
        Route::get('contracts/{contractId}/penalties/shop-drawing-rejection-candidates', ListShopDrawingRejectionCandidatesController::class)
            ->whereUuid('contractId')
            ->name('penalties.shop-drawing-rejection-candidates');
        Route::get('contracts/{contractId}/penalties/milestone-date-variance-sources', ListMilestoneDateVarianceSourcesController::class)
            ->whereUuid('contractId')
            ->name('penalties.milestone-date-variance-sources');
        Route::post('contracts/{contractId}/site/outages/{outageId}/evidence', UploadSiteSystemOutageEvidenceController::class)
            ->whereUuid('contractId')
            ->whereUuid('outageId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.outages.evidence.upload');
        Route::post('contracts/{contractId}/site/commands:verify-outage', VerifySiteSystemOutageController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.outages.verify');
        Route::get('contracts/{contractId}/site/team-changes', ListSiteTeamChangesController::class)
            ->whereUuid('contractId')->name('site.team-changes.list');
        Route::get('contracts/{contractId}/site/team-changes/{changeId}/cv', DownloadSiteTeamMemberCvController::class)
            ->whereUuid('contractId')->whereUuid('changeId')->name('site.team-changes.cv.download');
        Route::post('contracts/{contractId}/site/team-changes', RequestSiteTeamMemberChangeController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.team-changes.request');
        Route::post('contracts/{contractId}/site/team-members/{memberId}/cv', UploadSiteTeamMemberCvController::class)
            ->whereUuid('contractId')->whereUuid('memberId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.team-members.cv.upload');
        Route::post('site/team-changes/{changeId}/commands:review', ReviewSiteTeamMemberChangeController::class)
            ->whereUuid('changeId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.team-changes.review');
        Route::post('contracts/{contractId}/site/team-members/{memberId}/commands:commence', RecordSiteTeamMemberCommencementController::class)
            ->whereUuid('contractId')->whereUuid('memberId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.team-members.commence');
        Route::get('contracts/{contractId}/site/my-inspection-requests', ListMySiteInspectionRequestsController::class)
            ->whereUuid('contractId')
            ->name('site.inspections.mine');
        Route::get('contracts/{contractId}/site/meeting-minutes', ListScopedSiteMeetingMinutesController::class)
            ->whereUuid('contractId')
            ->name('site.meeting-minutes.history');
        Route::get('contracts/{contractId}/site/daily-reports', ListScopedDailyProgressReportsController::class)
            ->whereUuid('contractId')
            ->name('site.daily-reports.history');
        Route::get('contracts/{contractId}/site/daily-report-drafts', ListMyDailyProgressReportDraftsController::class)
            ->whereUuid('contractId')
            ->name('site.daily-reports.drafts');
        Route::get('contracts/{contractId}/site/notifications', ListSiteNotificationsController::class)
            ->whereUuid('contractId')->name('site.notifications.index');
        Route::get('contracts/{contractId}/site/notifications/stream', StreamSiteNotificationsController::class)
            ->whereUuid('contractId')->name('site.notifications.stream');
        Route::post('contracts/{contractId}/site/notifications/{notificationId}/commands:read', MarkSiteNotificationReadController::class)
            ->whereUuid('contractId')->whereUuid('notificationId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.notifications.read');
        Route::post('contracts/{contractId}/site/notifications/commands:read-all', MarkAllSiteNotificationsReadController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.notifications.read-all');
        Route::put('contracts/{contractId}/site/notification-preferences', UpdateSiteNotificationPreferencesController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)
            ->name('site.notifications.preferences.update');
        Route::get('contracts/{contractId}/site/daily-reports/{reportId}/photos/{fileVersionId}', DownloadDailyProgressReportPhotoController::class)
            ->whereUuid('contractId')->whereUuid('reportId')->whereUuid('fileVersionId')
            ->name('site.daily-reports.photos.download');
        Route::get('contracts/{contractId}/site/inspections/{inspectionId}/evidence/{fileVersionId}', DownloadSiteInspectionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('inspectionId')->whereUuid('fileVersionId')
            ->name('site.inspections.evidence.download');
        Route::get('contracts/{contractId}/site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/evidence/{fileVersionId}', DownloadSiteMeetingActionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('meetingMinutesId')->whereUuid('actionId')->whereUuid('fileVersionId')
            ->name('site.meeting-minutes.actions.evidence.download');
        Route::get('contracts/{contractId}/site/inspections/{inspectionId}/correction-follow-ups/{correctionId}/evidence/{fileVersionId}', DownloadGradeCCorrectionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('inspectionId')->whereUuid('correctionId')->whereUuid('fileVersionId')
            ->name('site.inspections.correction-evidence.download');
        Route::get('contracts/{contractId}/site/inspection-options', ListSiteInspectionSubmissionOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.inspections.submission-options');
        Route::get('contracts/{contractId}/site/inspection-assistant', [SiteInspectionAssistantController::class, 'show'])
            ->whereUuid('contractId')
            ->name('site.inspections.assistant.show');
        Route::post('contracts/{contractId}/site/inspection-assistant/drafts', [SiteInspectionAssistantController::class, 'draft'])
            ->whereUuid('contractId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:20,1'])->name('site.inspections.assistant.draft');
        // Spec 350: Site Assistant for the daily progress report (drafts only).
        Route::get('contracts/{contractId}/site/daily-report-assistant', [SiteDailyReportAssistantController::class, 'show'])
            ->whereUuid('contractId')
            ->name('site.daily-reports.assistant.show');
        Route::post('contracts/{contractId}/site/daily-report-assistant/drafts', [SiteDailyReportAssistantController::class, 'draft'])
            ->whereUuid('contractId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:20,1'])->name('site.daily-reports.assistant.draft');
        // Spec 351: Site Assistant for the RFI and NCR forms (drafts only).
        Route::get('contracts/{contractId}/site/rfi-assistant', [SiteIssueAssistantController::class, 'rfi'])
            ->whereUuid('contractId')
            ->name('site.rfis.assistant.show');
        Route::post('contracts/{contractId}/site/rfi-assistant/drafts', [SiteIssueAssistantController::class, 'rfiDraft'])
            ->whereUuid('contractId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:20,1'])->name('site.rfis.assistant.draft');
        Route::get('contracts/{contractId}/site/ncr-assistant', [SiteIssueAssistantController::class, 'ncr'])
            ->whereUuid('contractId')
            ->name('site.ncrs.assistant.show');
        Route::post('contracts/{contractId}/site/ncr-assistant/drafts', [SiteIssueAssistantController::class, 'ncrDraft'])
            ->whereUuid('contractId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:20,1'])->name('site.ncrs.assistant.draft');
        // Spec 356: the AI helpers this person can use, for the row on Home (nothing while the AI is off).
        Route::get('assistant/helpers', [AssistantHelpersController::class, 'show'])->name('assistant.helpers.show');
        // Spec 357: the site agent; plans a request into site-form drafts, never sends.
        Route::get('agent', [SiteAgentController::class, 'show'])->name('agent.show');
        Route::post('contracts/{contractId}/agent/plans', [SiteAgentController::class, 'plan'])
            ->whereUuid('contractId')->middleware([RequireCompanyMutationEntitlement::class, 'throttle:10,1'])->name('agent.plan');
        // Spec 353: Ask your project (managers; read-only answers).
        Route::get('projects/{projectId}/ask', [AskYourProjectController::class, 'show'])
            ->whereUuid('projectId')
            ->name('projects.ask.show');
        Route::post('projects/{projectId}/ask', [AskYourProjectController::class, 'ask'])
            ->whereUuid('projectId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:20,1'])->name('projects.ask');
        Route::get('contracts/{contractId}/site/saved-on-site', [SiteSavedOnSiteController::class, 'index'])
            ->whereUuid('contractId')
            ->middleware('throttle:120,1')->name('site.saved-on-site.index');
        Route::post('contracts/{contractId}/site/saved-on-site/{recordType}/{recordId}', [SiteSavedOnSiteController::class, 'store'])
            ->whereUuid('contractId')->whereIn('recordType', ['inspection-request', 'daily-report', 'ncr', 'ncr-response'])->whereUuid('recordId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:60,1'])->name('site.saved-on-site.store');
        Route::get('contracts/{contractId}/site/voice-notes/{recordType}/{recordId}', [SiteVoiceNoteController::class, 'index'])
            ->whereUuid('contractId')->whereIn('recordType', ['inspection-request', 'daily-report'])->whereUuid('recordId')
            ->name('site.voice-notes.index');
        Route::post('contracts/{contractId}/site/voice-notes/{recordType}/{recordId}', [SiteVoiceNoteController::class, 'store'])
            ->whereUuid('contractId')->whereIn('recordType', ['inspection-request', 'daily-report'])->whereUuid('recordId')
            ->middleware([RequireCompanyMutationEntitlement::class, 'throttle:30,1'])->name('site.voice-notes.store');
        Route::get('contracts/{contractId}/site/voice-notes/{recordType}/{recordId}/{fileVersionId}', [SiteVoiceNoteController::class, 'show'])
            ->whereUuid('contractId')->whereIn('recordType', ['inspection-request', 'daily-report'])->whereUuid('recordId')->whereUuid('fileVersionId')
            ->name('site.voice-notes.show');
        Route::get('contracts/{contractId}/site/contractor-drawing-options', ListSiteContractorDrawingOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.contractor-drawings.submission-options');
        Route::get('contracts/{contractId}/site/contractor-drawing-history', ListSiteContractorDrawingHistoryController::class)
            ->whereUuid('contractId')
            ->name('site.contractor-drawings.history');
        Route::post('contracts/{contractId}/site/contractor-drawing-reviews/{reviewId}/disputes', SubmitSiteContractorDrawingDisputeController::class)
            ->whereUuid('contractId')->whereUuid('reviewId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.contractor-drawings.disputes.submit');
        Route::get('contracts/{contractId}/site/contractor-drawing-reviews/{reviewId}/evidence/{fileVersionId}/content', DownloadSiteContractorDrawingEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('reviewId')->whereUuid('fileVersionId')
            ->name('site.contractor-drawings.evidence.download');
        Route::get('contracts/{contractId}/site/contractor-drawing-escalations', ListSiteContractorDrawingEscalationsController::class)
            ->whereUuid('contractId')
            ->name('site.contractor-drawings.escalations');
        Route::post('contracts/{contractId}/site/contractor-drawings/{drawingId}/evidence', UploadSiteContractorDrawingEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('drawingId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.contractor-drawings.evidence.upload');
        Route::get('contracts/{contractId}/site/contractor-drawings/review-queue', ListSiteContractorDrawingReviewQueueController::class)
            ->whereUuid('contractId')
            ->name('site.contractor-drawings.review-queue');
        Route::get('contracts/{contractId}/site/contractor-drawing-disputes/{disputeId}/evidence/{fileVersionId}/content', DownloadSiteContractorDrawingDisputeEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('disputeId')->whereUuid('fileVersionId')
            ->name('site.contractor-drawing-disputes.evidence.download');
        Route::get('contracts/{contractId}/site/contractor-drawings/{drawingId}/source/{fileVersionId}/content', DownloadSiteContractorDrawingSubmissionController::class)
            ->whereUuid('contractId')->whereUuid('drawingId')->whereUuid('fileVersionId')
            ->name('site.contractor-drawings.submission-source');
        Route::get('contracts/{contractId}/site/contractor-drawings/{drawingId}', ReadScopedSiteContractorDrawingController::class)
            ->whereUuid('contractId')->whereUuid('drawingId')
            ->name('site.contractor-drawings.show');
        Route::get('contracts/{contractId}/site/rfi-options', ListSiteRfiSubmissionOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.rfis.submission-options');
        Route::get('contracts/{contractId}/site/rfi-routing-options', ListSiteRfiRoutingOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.rfis.routing-options');
        Route::get('contracts/{contractId}/site/rfi-response-options', ListSiteRfiResponseOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.rfis.response-options');
        Route::get('contracts/{contractId}/site/rfi-history', ListSiteRfiHistoryController::class)
            ->whereUuid('contractId')
            ->name('site.rfis.history');
        Route::get('contracts/{contractId}/site/rfis/{rfiId}/attachments/{kind}/{fileVersionId}', DownloadSiteRfiAttachmentController::class)
            ->whereUuid('contractId')->whereUuid('rfiId')->whereIn('kind', ['question', 'answer'])->whereUuid('fileVersionId')
            ->name('site.rfis.attachments.download');
        Route::post('site/inspection-requests', SubmitSiteInspectionController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.submit');
        Route::post('contracts/{contractId}/site/rfi-answers/{answerId}/commands:submit-reinspection', SubmitSiteRfiReinspectionController::class)
            ->whereUuid('contractId')->whereUuid('answerId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.reinspection.submit');
        Route::post('site/daily-reports', SubmitDailyProgressReportController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.daily-reports.submit');
        Route::post('site/meeting-minutes', IssueSiteMeetingMinutesController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.meeting-minutes.issue');
        Route::post('site/meeting-minutes/{meetingMinutesId}/follow-ups', IssueSiteMeetingFollowUpController::class)
            ->whereUuid('meetingMinutesId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.meeting-minutes.follow-ups.issue');
        Route::get('site/meeting-minutes/{meetingMinutesId}', ReadScopedSiteMeetingMinutesController::class)
            ->whereUuid('meetingMinutesId')
            ->name('site.meeting-minutes.show');
        Route::post('site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/commands:complete', CompleteSiteMeetingActionController::class)
            ->whereUuid('meetingMinutesId')->whereUuid('actionId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.meeting-minutes.actions.complete');
        Route::post('contracts/{contractId}/site/meeting-minutes/{meetingMinutesId}/actions/{actionId}/evidence', UploadSiteMeetingActionEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('meetingMinutesId')->whereUuid('actionId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.meeting-minutes.actions.evidence.upload');
        Route::post('site/rfis', SubmitSiteRfiController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.submit');
        Route::post('contracts/{contractId}/site/rfis/{rfiId}/question-attachments', UploadSiteRfiQuestionAttachmentController::class)
            ->whereUuid('contractId')->whereUuid('rfiId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.question-attachments.upload');
        Route::post('contracts/{contractId}/site/rfis/{rfiId}/answers/{answerId}/attachments', UploadSiteRfiAnswerAttachmentController::class)
            ->whereUuid('contractId')->whereUuid('rfiId')->whereUuid('answerId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.answer-attachments.upload');
        Route::post('site/rfis/{rfiId}/commands:assign', AssignSiteRfiController::class)
            ->whereUuid('rfiId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.assign');
        Route::post('site/rfis/{rfiId}/commands:answer', AnswerSiteRfiController::class)
            ->whereUuid('rfiId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.rfis.answer');
        Route::get('site/rfis/{rfiId}', ReadScopedSiteRfiController::class)->whereUuid('rfiId')->name('site.rfis.show');
        Route::post('contracts/{contractId}/site/daily-reports/{dailyReportId}/photos', UploadDailyProgressReportPhotoController::class)
            ->whereUuid('contractId')
            ->whereUuid('dailyReportId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.daily-reports.photos.upload');
        Route::post('site/daily-reports/{dailyReportId}/commands:revise', ReviseDailyProgressReportController::class)
            ->whereUuid('dailyReportId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.daily-reports.revise');
        // Owner request 2026-12-08: paper-form details of a daily report, and its printable read.
        Route::get('contracts/{contractId}/site/daily-reports/{dailyReportId}/sheet', [DailyReportSheetController::class, 'show'])
            ->whereUuid('contractId')->whereUuid('dailyReportId')->name('site.daily-reports.sheet.show');
        Route::put('contracts/{contractId}/site/daily-reports/{dailyReportId}/sheet', [DailyReportSheetController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('dailyReportId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:60,1')->name('site.daily-reports.sheet.update');
        // Owner request 2026-12-08: the AMC paper site forms, filled, answered and printed in the system.
        Route::get('site/form-definitions', [SiteFormController::class, 'definitions'])->name('site.forms.definitions');
        Route::get('contracts/{contractId}/site/forms', [SiteFormController::class, 'index'])
            ->whereUuid('contractId')->name('site.forms.index');
        Route::post('contracts/{contractId}/site/forms', [SiteFormController::class, 'store'])
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:60,1')->name('site.forms.store');
        Route::get('contracts/{contractId}/site/forms/{formId}', [SiteFormController::class, 'show'])
            ->whereUuid('contractId')->whereUuid('formId')->name('site.forms.show');
        Route::put('contracts/{contractId}/site/forms/{formId}', [SiteFormController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('formId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:120,1')->name('site.forms.update');
        Route::post('contracts/{contractId}/site/forms/{formId}/commands:submit', [SiteFormController::class, 'submit'])
            ->whereUuid('contractId')->whereUuid('formId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:60,1')->name('site.forms.submit');
        Route::post('contracts/{contractId}/site/forms/{formId}/commands:reply', [SiteFormController::class, 'reply'])
            ->whereUuid('contractId')->whereUuid('formId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:60,1')->name('site.forms.reply');
        Route::post('contracts/{contractId}/site/forms/{formId}/commands:close', [SiteFormController::class, 'close'])
            ->whereUuid('contractId')->whereUuid('formId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:60,1')->name('site.forms.close');
        Route::get('contracts/{contractId}/site/registers/inspection-requests', [SiteFormController::class, 'inspectionRegister'])
            ->whereUuid('contractId')->name('site.registers.inspection-requests');
        Route::get('contracts/{contractId}/site/registers/shop-drawings', [SiteFormController::class, 'drawingRegister'])
            ->whereUuid('contractId')->name('site.registers.shop-drawings');
        Route::get('contracts/{contractId}/site/registers/rfis', [SiteFormController::class, 'rfiRegister'])
            ->whereUuid('contractId')->name('site.registers.rfis');
        Route::get('contracts/{contractId}/site/registers/meeting-minutes', [SiteFormController::class, 'meetingRegister'])
            ->whereUuid('contractId')->name('site.registers.meeting-minutes');
        Route::get('contracts/{contractId}/site/work-items', [SiteFormController::class, 'workItems'])
            ->whereUuid('contractId')->name('site.forms.work-items');
        Route::get('contracts/{contractId}/site/itp', [SiteItpController::class, 'index'])
            ->whereUuid('contractId')->name('site.itp.index');
        Route::post('contracts/{contractId}/site/itp', [SiteItpController::class, 'store'])
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:30,1')->name('site.itp.store');
        Route::get('contracts/{contractId}/site/itp/compliance', [SiteItpController::class, 'compliance'])
            ->whereUuid('contractId')->name('site.itp.compliance');
        Route::get('contracts/{contractId}/site/quality-report', SiteQualityMonthlyReportController::class)
            ->whereUuid('contractId')->name('site.quality-report.show');
        Route::get('contracts/{contractId}/site/concrete', [ConcreteQuantityController::class, 'show'])
            ->whereUuid('contractId')->name('site.concrete.show');
        Route::put('contracts/{contractId}/site/concrete/tolerance', [ConcreteQuantityController::class, 'tolerance'])
            ->whereUuid('contractId')->name('site.concrete.tolerance');
        Route::get('contracts/{contractId}/site/risks', [ContractRiskController::class, 'index'])
            ->whereUuid('contractId')->name('site.risks.index');
        Route::post('contracts/{contractId}/site/risks', [ContractRiskController::class, 'store'])
            ->whereUuid('contractId')->name('site.risks.store');
        Route::put('contracts/{contractId}/site/risks/{riskId}', [ContractRiskController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('riskId')->name('site.risks.update');
        // Staff tasks (owner decision 11 Dec 2026): a site manager gives tasks to their own company's site staff.
        Route::get('contracts/{contractId}/site/staff-tasks', [ContractStaffTaskController::class, 'index'])
            ->whereUuid('contractId')->name('site.staff-tasks.index');
        Route::post('contracts/{contractId}/site/staff-tasks', [ContractStaffTaskController::class, 'store'])
            ->whereUuid('contractId')->name('site.staff-tasks.store');
        Route::put('contracts/{contractId}/site/staff-tasks/{taskId}', [ContractStaffTaskController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('taskId')->name('site.staff-tasks.update');
        Route::post('contracts/{contractId}/site/staff-tasks/{taskId}/files', [ContractStaffTaskController::class, 'attach'])
            ->whereUuid('contractId')->whereUuid('taskId')->name('site.staff-tasks.files.store');
        Route::get('contracts/{contractId}/site/staff-tasks/{taskId}/files/{fileVersionId}', [ContractStaffTaskController::class, 'file'])
            ->whereUuid('contractId')->whereUuid('taskId')->whereUuid('fileVersionId')->name('site.staff-tasks.files.show');
        Route::get('contracts/{contractId}/site/itp/{planId}', [SiteItpController::class, 'show'])
            ->whereUuid('contractId')->whereUuid('planId')->name('site.itp.show');
        Route::put('contracts/{contractId}/site/itp/{planId}', [SiteItpController::class, 'update'])
            ->whereUuid('contractId')->whereUuid('planId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:120,1')->name('site.itp.update');
        Route::post('contracts/{contractId}/site/itp/{planId}/commands:issue', [SiteItpController::class, 'issue'])
            ->whereUuid('contractId')->whereUuid('planId')
            ->middleware(RequireCompanyMutationEntitlement::class)->middleware('throttle:30,1')->name('site.itp.issue');
        Route::get('site/daily-reports/{dailyReportId}', ReadScopedDailyProgressReportController::class)
            ->whereUuid('dailyReportId')
            ->name('site.daily-reports.show');
        Route::post('contracts/{contractId}/site/inspection-requests/{inspectionRequestId}/evidence', UploadSiteInspectionEvidenceController::class)
            ->whereUuid('contractId')
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.evidence.upload');
        Route::get('site/inspection-requests/{inspectionRequestId}', ReadScopedSiteInspectionController::class)
            ->whereUuid('inspectionRequestId')
            ->name('site.inspections.show');
        Route::get('site/inspection-requests/{inspectionRequestId}/dispute-context', ReadSiteGradeDisputeContextController::class)
            ->whereUuid('inspectionRequestId')
            ->name('site.inspections.grade-dispute-context');
        Route::get('site/inspection-requests/{inspectionRequestId}/dispute-receipts', ListSiteGradeDisputeReceiptsController::class)
            ->whereUuid('inspectionRequestId')
            ->name('site.inspections.grade-dispute-receipts');
        Route::post('site/inspection-requests/{inspectionRequestId}/grades', RecordGradeCCorrectionController::class)
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.grade-c');
        Route::post('site/inspection-requests/{inspectionRequestId}/inspection-photos', UploadClaimedInspectionPhotoController::class)
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.photos.upload');
        Route::post('site/inspection-requests/{inspectionRequestId}/correction-evidence', UploadGradeCCorrectionEvidenceController::class)
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.correction-evidence.upload');
        Route::post('site/inspection-requests/{inspectionRequestId}/commands:resubmit-correction', ResubmitGradeCCorrectionController::class)
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.correction-resubmit');
        Route::post('site/inspection-requests/{inspectionRequestId}/commands:dispute-grade', SubmitSiteGradeDisputeController::class)
            ->whereUuid('inspectionRequestId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.grade-dispute');
        Route::post('site/grade-disputes/{gradeDisputeId}/commands:{action}', RecordSiteGradeDisputeActionController::class)
            ->whereUuid('gradeDisputeId')->whereIn('action', ['review', 'escalate', 'decide', 'release'])
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.grade-disputes.action');
        Route::get('site/grade-disputes/{gradeDisputeId}/history', ReadSiteGradeDisputeHistoryController::class)
            ->whereUuid('gradeDisputeId')->name('site.grade-disputes.history');
        Route::post('site/ncrs', RaiseManualSiteNcrController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.ncrs.raise');
        Route::get('contracts/{contractId}/site/ncr-raise-options', \App\Modules\Site\Http\Controllers\SiteNcrRaiseOptionsController::class)
            ->whereUuid('contractId')
            ->name('site.ncrs.raise-options');
        Route::get('contracts/{contractId}/site/ncrs', ListScopedSiteNcrsController::class)
            ->whereUuid('contractId')
            ->name('site.ncrs.index');
        Route::get('contracts/{contractId}/site/ncrs/{ncrId}/evidence/{kind}/{fileVersionId}', DownloadManualSiteNcrEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('ncrId')->whereIn('kind', ['ncr', 'response', 'decision'])->whereUuid('fileVersionId')
            ->name('site.ncrs.evidence.download');
        Route::get('contracts/{contractId}/site/grade-d-ncrs/{ncrId}/responses/{responseId}/evidence/{fileVersionId}', DownloadGradeDSiteNcrResponseEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('ncrId')->whereUuid('responseId')->whereUuid('fileVersionId')
            ->name('site.grade-d-ncrs.response-evidence.download');
        Route::post('site/ncrs/{ncrId}/commands:respond', RespondToManualSiteNcrController::class)
            ->whereUuid('ncrId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.ncrs.respond');
        Route::post('site/grade-d-ncrs/{ncrId}/commands:respond', RespondToGradeDSiteNcrController::class)
            ->whereUuid('ncrId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.grade-d-ncrs.respond');
        Route::post('site/grade-d-ncrs/{ncrId}/commands:review', ReviewGradeDSiteNcrController::class)
            ->whereUuid('ncrId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.grade-d-ncrs.review');
        Route::post('site/ncrs/{ncrId}/commands:review', ReviewManualSiteNcrController::class)
            ->whereUuid('ncrId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.ncrs.review');
        Route::post('contracts/{contractId}/site/ncrs/{ncrId}/evidence/{kind}/{recordId}', UploadSiteNcrEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('ncrId')->whereIn('kind', ['ncr', 'response', 'decision'])->whereUuid('recordId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.ncrs.evidence.upload');
        Route::post('contracts/{contractId}/site/ncrs/{ncrId}/commands:change-deadline', ChangeManualSiteNcrDeadlineController::class)
            ->whereUuid('contractId')->whereUuid('ncrId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.ncrs.deadline.change');
        Route::post('contracts/{contractId}/site/grade-d-ncrs/{ncrId}/evidence/response/{responseId}', UploadGradeDSiteNcrResponseEvidenceController::class)
            ->whereUuid('contractId')->whereUuid('ncrId')->whereUuid('responseId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.grade-d-ncrs.response-evidence.upload');
        Route::post('site/contractor-drawings', SubmitSiteContractorDrawingController::class)
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.contractor-drawings.submit');
        Route::post('site/contractor-drawings/{drawingId}/commands:review', ApproveSiteContractorDrawingController::class)
            ->whereUuid('drawingId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.contractor-drawings.review');
        Route::post('contracts/{contractId}/site/inspections/{inspectionId}/commands:claim', ClaimSiteInspectionController::class)
            ->whereUuid('contractId')
            ->whereUuid('inspectionId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.claim');
        Route::post('contracts/{contractId}/site/inspections/{inspectionId}/commands:reassign', ReassignSiteInspectionController::class)
            ->whereUuid('contractId')
            ->whereUuid('inspectionId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.reassign');
        // Owner decision 11 Dec 2026: the Resident Engineer sends a new request straight to one site engineer.
        Route::get('contracts/{contractId}/site/inspections/to-send', [SendSiteInspectionController::class, 'index'])
            ->whereUuid('contractId')->name('site.inspections.to-send');
        Route::post('contracts/{contractId}/site/inspections/{inspectionId}/commands:send', [SendSiteInspectionController::class, 'send'])
            ->whereUuid('contractId')
            ->whereUuid('inspectionId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('site.inspections.send');
        Route::get('contracts/{contractId}/site-handover/eligible-signers', ListEligibleContractSiteHandoverSignersController::class)
            ->whereUuid('contractId')
            ->name('contracts.site-handover.eligible-signers');
        Route::post('contracts/{contractId}/site-handovers', CreateContractSiteHandoverController::class)
            ->whereUuid('contractId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.site-handovers.store');
        Route::post('contracts/{contractId}/site-handovers/{handoverId}/commands:sign', SignContractSiteHandoverController::class)
            ->whereUuid('contractId')
            ->whereUuid('handoverId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.site-handovers.sign');
        Route::post('contracts/{contractId}/site-handovers/{handoverId}/commands:revise', ReviseContractSiteHandoverController::class)
            ->whereUuid('contractId')
            ->whereUuid('handoverId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.site-handovers.revise');
        Route::post('contracts/{contractId}/site-handovers/{handoverId}/attachments', UploadContractSiteHandoverAttachmentController::class)
            ->whereUuid('contractId')
            ->whereUuid('handoverId')
            ->middleware(RequireCompanyMutationEntitlement::class)->name('contracts.site-handovers.attachments.upload');
        Route::get('projects/{projectId}/design/disciplines', DesignDisciplineCatalogController::class)
            ->whereUuid('projectId')
            ->name('design.disciplines.catalog');
        Route::get('projects/{projectId}/design/register', DesignProjectDisciplineRegisterController::class)
            ->whereUuid('projectId')
            ->name('design.register.show');
        Route::get('projects/{projectId}/design/concept-gate', ReadDesignProjectConceptGateController::class)
            ->whereUuid('projectId')
            ->name('design.concept-gate.show');
        Route::post('projects/{projectId}/design/concept-gate', ConfigureDesignProjectConceptGateController::class)
            ->whereUuid('projectId')
            ->name('design.concept-gate.configure');
        Route::get('projects/{projectId}/design/concepts', DesignConceptHistoryController::class)
            ->whereUuid('projectId')
            ->name('design.concepts.index');
        Route::post('projects/{projectId}/design/concepts', SubmitDesignConceptController::class)
            ->whereUuid('projectId')
            ->name('design.concepts.submit');
        Route::post('projects/{projectId}/design/concepts/{conceptId}/decisions', RecordDesignConceptDecisionController::class)
            ->whereUuid('projectId')
            ->whereUuid('conceptId')
            ->name('design.concepts.decide');
        Route::get('projects/{projectId}/design/concepts/{conceptId}/files/{fileVersionId}/content', DownloadDesignConceptFileController::class)
            ->whereUuid('projectId')
            ->whereUuid('conceptId')
            ->whereUuid('fileVersionId')
            ->name('design.concepts.files.content');
        Route::get('projects/{projectId}/design/drawing-prefix', ReadDesignProjectDrawingPrefixController::class)
            ->whereUuid('projectId')
            ->name('design.drawing-prefix.show');
        Route::post('projects/{projectId}/design/drawing-prefix', ConfigureDesignProjectDrawingPrefixController::class)
            ->whereUuid('projectId')
            ->name('design.drawing-prefix.configure');
        Route::get('projects/{projectId}/design/disciplines/lead-candidates', ListDesignDisciplineLeadCandidatesController::class)
            ->whereUuid('projectId')
            ->name('design.disciplines.lead-candidates');
        Route::put('projects/{projectId}/design/disciplines/{discipline}/lead', AssignDesignDisciplineLeadController::class)
            ->whereUuid('projectId')
            ->whereIn('discipline', ['architectural', 'structural', 'mep', 'low-current', 'civil'])
            ->name('design.disciplines.assign-lead');
        Route::get('projects/{projectId}/design/dependencies', ListDesignDependenciesController::class)
            ->whereUuid('projectId')
            ->name('design.dependencies.index');
        Route::get('projects/{projectId}/design/dependencies/eligible-responsibles', ListDesignDependencyResponsiblesController::class)
            ->whereUuid('projectId')
            ->name('design.dependencies.eligible-responsibles');
        Route::post('projects/{projectId}/design/dependencies', RecordDesignDependencyController::class)
            ->whereUuid('projectId')
            ->name('design.dependencies.store');
        Route::post('projects/{projectId}/design/dependencies/{dependencyId}/commands/close', CloseDesignDependencyController::class)
            ->whereUuid('projectId')
            ->whereUuid('dependencyId')
            ->name('design.dependencies.close');
        Route::post('projects/{projectId}/design/drawings', RegisterDesignDrawingController::class)
            ->whereUuid('projectId')
            ->name('design.drawings.register');
        Route::put('projects/{projectId}/design/drawings/{drawingId}/sheet-details', UpdateDesignDrawingSheetDetailsController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawings.sheet-details.update');
        // Owner decision 16 Dec 2026: edit a drawing; delete it with the consultant project director's approval.
        Route::get('projects/{projectId}/design/drawing-removals', [DesignDrawingManagementController::class, 'pending'])
            ->whereUuid('projectId')
            ->name('design.drawings.removals.pending');
        Route::get('projects/{projectId}/design/drawings/{drawingId}/manage', [DesignDrawingManagementController::class, 'show'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawings.manage.show');
        Route::put('projects/{projectId}/design/drawings/{drawingId}', [DesignDrawingManagementController::class, 'update'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawings.update');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/commands/request-removal', [DesignDrawingManagementController::class, 'requestRemoval'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawings.removal.request');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/commands/decide-removal', [DesignDrawingManagementController::class, 'decideRemoval'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawings.removal.decide');
        Route::get('projects/{projectId}/design/drawings', ListProjectDesignDrawingsController::class)
            ->whereUuid('projectId')
            ->name('design.drawings.index');
        Route::get('projects/{projectId}/design/revision-decision-queue', ListDesignCeoDecisionQueueController::class)
            ->whereUuid('projectId')
            ->name('design.revisions.ceo-queue');
        Route::get('projects/{projectId}/design/drawing-revisions', ListDesignDrawingRevisionsBatchController::class)
            ->whereUuid('projectId')
            ->name('design.drawing-revisions.batch');
        Route::get('projects/{projectId}/design/drawings/{drawingId}/revisions', ListDesignDrawingRevisionsController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawing-revisions.index');
        Route::get('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/evidence', DownloadDesignDrawingRevisionEvidenceController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.evidence.download');
        Route::get('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/viewer', OpenDesignDrawingRevisionViewerController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.viewer');
        Route::get('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/site-notes', [DesignSiteNoteController::class, 'index'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.site-notes.index');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/site-notes', [DesignSiteNoteController::class, 'store'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.site-notes.store');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/site-notes/{noteId}/commands/withdraw', [DesignSiteNoteController::class, 'withdraw'])
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->whereUuid('noteId')
            ->name('design.drawing-revisions.site-notes.withdraw');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/revisions', ReserveDesignDrawingRevisionController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawing-revisions.reserve');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/commands/attach-evidence', AttachDesignRevisionEvidenceController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.attach-evidence');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/commands/upload-evidence', UploadDesignRevisionEvidenceController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereUuid('revisionId')
            ->name('design.drawing-revisions.upload-evidence');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/commands/submit', SubmitDesignDrawingController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.drawing.submit');
        Route::post('projects/{projectId}/design/transmittals', CreateDesignTransmittalController::class)
            ->whereUuid('projectId')
            ->name('design.transmittals.store');
        Route::put('projects/{projectId}/design/transmittals/review-sla/commands/configure', ConfigureDesignProjectTransmittalReviewSlaController::class)
            ->whereUuid('projectId')
            ->name('design.transmittals.review-sla.configure');
        Route::post('projects/{projectId}/design/transmittals/{transmittalId}/commands/receive', ReceiveDesignTransmittalController::class)
            ->whereUuid('projectId')
            ->whereUuid('transmittalId')
            ->name('design.transmittals.receive');
        Route::post('projects/{projectId}/design/revisions/{revisionId}/comments', RaiseDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('revisionId')
            ->name('design.comments.raise');
        Route::get('projects/{projectId}/design/comments', ListProjectDesignCommentsController::class)
            ->whereUuid('projectId')
            ->name('design.comments.index');
        Route::get('projects/{projectId}/design/comments/{commentId}', ShowDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('commentId')
            ->name('design.comments.show');
        Route::post('projects/{projectId}/design/comments/{commentId}/commands/respond', RespondToDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('commentId')
            ->name('design.comments.respond');
        Route::post('projects/{projectId}/design/comments/{commentId}/commands/resolve', ResolveDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('commentId')
            ->name('design.comments.resolve');
        Route::post('projects/{projectId}/design/comments/{commentId}/commands/close', CloseDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('commentId')
            ->name('design.comments.close');
        Route::post('projects/{projectId}/design/comments/{commentId}/commands/dispute', DisputeDesignCommentController::class)
            ->whereUuid('projectId')
            ->whereUuid('commentId')
            ->name('design.comments.dispute');
        Route::get('projects/{projectId}/design/transmittals/receipt-inbox', DesignTransmittalReceiptInboxController::class)
            ->whereUuid('projectId')
            ->name('design.transmittals.receipt-inbox');
        // Stitch S05 / S06: read-only register; the receipt inbox above stays a separate, narrower route.
        Route::get('projects/{projectId}/design/transmittals', [DesignTransmittalRegisterController::class, 'index'])
            ->whereUuid('projectId')
            ->name('design.transmittals.index');
        Route::get('projects/{projectId}/design/transmittals/{transmittalId}', [DesignTransmittalRegisterController::class, 'show'])
            ->whereUuid('projectId')
            ->whereUuid('transmittalId')
            ->name('design.transmittals.show');
        // Stitch diagram M6/M7: read-only design progress numbers over the caller's visible disciplines.
        Route::get('projects/{projectId}/design/metrics', DesignProgressMetricsController::class)
            ->whereUuid('projectId')
            ->name('design.metrics.show');
        // Stitch M5/M7: read-only approval log of CEO decisions over the caller's visible disciplines.
        Route::get('projects/{projectId}/design/approval-log', DesignApprovalLogController::class)
            ->whereUuid('projectId')
            ->name('design.approval-log.index');
        // Stitch shared navigation: search the drawings, comments and transmittals the caller can already read.
        Route::get('projects/{projectId}/design/search', DesignSearchController::class)
            ->whereUuid('projectId')
            ->middleware('throttle:60,1')
            ->name('design.search');
        // Stitch team workload; owner decision 2026-12-06: own company's people only, managers only.
        Route::get('projects/{projectId}/design/team-workload', DesignTeamWorkloadController::class)
            ->whereUuid('projectId')
            ->name('design.team-workload.show');
        // Owner decision 2026-12-06: each design list download or print is recorded for the activity log.
        Route::post('projects/{projectId}/design/exports', RecordDesignExportController::class)
            ->whereUuid('projectId')
            ->name('design.exports.record');
        Route::get('projects/{projectId}/design/reviewers', ListEligibleDesignReviewersController::class)
            ->whereUuid('projectId')
            ->name('design.reviewers.index');
        Route::get('projects/{projectId}/design/review-queue', DesignTransmittalReviewQueueController::class)
            ->whereUuid('projectId')
            ->name('design.review-queue.index');
        Route::get('projects/{projectId}/notifications', ListProjectNotificationsController::class)
            ->whereUuid('projectId')->name('projects.notifications.index');
        Route::get('projects/{projectId}/notifications/stream', StreamProjectNotificationsController::class)
            ->whereUuid('projectId')->name('projects.notifications.stream');
        Route::get('projects/{projectId}/notifications/{notificationId}', OpenProjectNotificationController::class)
            ->whereUuid('projectId')->whereUuid('notificationId')->name('projects.notifications.show');
        Route::post('projects/{projectId}/notifications/{notificationId}/commands:read', MarkProjectNotificationReadController::class)
            ->whereUuid('projectId')->whereUuid('notificationId')->name('projects.notifications.read');
        Route::post('projects/{projectId}/notifications/commands:read-all', MarkAllProjectNotificationsReadController::class)
            ->whereUuid('projectId')->name('projects.notifications.read-all');
        // Owner decision 2026-12-17: why an action is blocked, a link if you can fix it, else tell who can (once a day).
        Route::post('projects/{projectId}/blocker-help', BlockerHelpController::class)
            ->whereUuid('projectId')->middleware('throttle:60,1')->name('projects.blocker-help');
        Route::get('projects/{projectId}/design/transmittals/{transmittalId}/files/{fileVersionId}/content', DownloadAssignedDesignTransmittalFileController::class)
            ->whereUuid('projectId')
            ->whereUuid('transmittalId')
            ->whereUuid('fileVersionId')
            ->name('design.transmittals.files.content');
        Route::post('projects/{projectId}/design/transmittals/{transmittalId}/commands/upload-cover-letter', UploadDesignTransmittalCoverLetterController::class)
            ->whereUuid('projectId')
            ->whereUuid('transmittalId')
            ->name('design.transmittals.upload-cover-letter');
        Route::post('projects/{projectId}/design/transmittals/{transmittalId}/commands/issue', IssueDesignTransmittalController::class)
            ->whereUuid('projectId')
            ->whereUuid('transmittalId')
            ->name('design.transmittals.issue');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/commands/signoff', RecordDesignTechnicalSignoffController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->name('design.revisions.signoff');
        Route::post('projects/{projectId}/design/drawings/{drawingId}/commands/ceo-{decision}', DecideDesignRevisionAsCeoController::class)
            ->whereUuid('projectId')
            ->whereUuid('drawingId')
            ->whereIn('decision', ['approve', 'reject'])
            ->name('design.revisions.ceo-decision');
        Route::post('projects/{projectId}/design/disciplines/{discipline}/commands/freeze', FreezeDesignDisciplineController::class)
            ->whereUuid('projectId')
            ->whereIn('discipline', ['architectural', 'structural', 'mep', 'low-current', 'civil'])
            ->name('design.disciplines.freeze');
        Route::post('projects/{projectId}/design/disciplines/{discipline}/commands/unfreeze', UnfreezeDesignDisciplineController::class)
            ->whereUuid('projectId')
            ->whereIn('discipline', ['architectural', 'structural', 'mep', 'low-current', 'civil'])
            ->name('design.disciplines.unfreeze');
        Route::get('projects/{projectId}/design/tender-readiness', DesignTenderReadinessController::class)
            ->whereUuid('projectId')
            ->name('design.tender-readiness');
        Route::post('projects/{projectId}/tenders/commands/publish', PublishTenderPackageController::class)
            ->whereUuid('projectId')
            ->name('tender.packages.publish');
        Route::post('tenders/{tenderId}/commands:register', RegisterTenderInterestController::class)
            ->whereUuid('tenderId')
            ->name('tender.registration.store');
        Route::post('tenders/{tenderId}/registrations/{registrationId}/commands:upload-prequalification-evidence', UploadTenderPrequalificationEvidenceController::class)
            ->whereUuid('tenderId')
            ->whereUuid('registrationId')
            ->name('tender.prequalification-evidence.upload');
        Route::post('tenders/{tenderId}/prequalification/commands:submit', SubmitTenderPrequalificationController::class)
            ->whereUuid('tenderId')
            ->name('tender.prequalification.submit');
        Route::get('tenders/{tenderId}/prequalification', ReadTenderPrequalificationController::class)
            ->whereUuid('tenderId')
            ->name('tender.prequalification.show');
        Route::get('tenders/{tenderId}/prequalification/evidence/{fileVersionId}/download', DownloadTenderPrequalificationEvidenceController::class)
            ->whereUuid('tenderId')
            ->whereUuid('fileVersionId')
            ->name('tender.prequalification-evidence.download');
        Route::get('tenders/{tenderId}/documents', ReadIssuedTenderDocumentsController::class)
            ->whereUuid('tenderId')
            ->name('tender.documents.show');
        // Owner request 19 Dec: an issued DWG/DXF drawing opens in the Autodesk viewer.
        Route::get('tenders/{tenderId}/documents/{fileVersionId}/viewer', OpenIssuedTenderDrawingViewerController::class)
            ->whereUuid(['tenderId', 'fileVersionId'])->name('tender.documents.viewer');
        Route::get('tenders/{tenderId}/documents/{fileVersionId}/download', DownloadIssuedTenderDocumentController::class)
            ->whereUuid('tenderId')
            ->whereUuid('fileVersionId')
            ->name('tender.documents.download');
        Route::post('tenders/{tenderId}/clarifications', SubmitTenderClarificationController::class)
            ->whereUuid('tenderId')
            ->name('tender.clarifications.submit');
        Route::get('tenders/{tenderId}/clarifications', ListTenderClarificationsController::class)
            ->whereUuid('tenderId')
            ->name('tender.clarifications.index');
        Route::get('tenders/{tenderId}/clarifications/{clarificationId}', ReadTenderClarificationController::class)
            ->whereUuid('tenderId')->whereUuid('clarificationId')
            ->name('tender.clarifications.show');
        Route::post('tenders/{tenderId}/clarifications/{clarificationId}/commands:answer', AnswerTenderClarificationController::class)
            ->whereUuid('tenderId')->whereUuid('clarificationId')
            ->name('tender.clarifications.answer');
        Route::post('tenders/{tenderId}/addenda/commands:publish', PublishTenderAddendumController::class)
            ->whereUuid('tenderId')->name('tender.addenda.publish');
        Route::get('tenders/{tenderId}/addenda/workspace', ReadTenderAddendumWorkspaceController::class)
            ->whereUuid('tenderId')->name('tender.addenda.workspace');
        Route::post('tenders/{tenderId}/addenda/{addendumNumber}/commands:acknowledge', AcknowledgeTenderAddendumController::class)
            ->whereUuid('tenderId')->whereNumber('addendumNumber')->name('tender.addenda.acknowledge');
        Route::post('tenders/{tenderId}/commands:submit-sealed-bid', SubmitSealedTenderBidController::class)
            ->whereUuid('tenderId')->name('tender.bids.submit');
        Route::post('tenders/{tenderId}/evaluation-configurations', ConfigureTenderEvaluationController::class)
            ->whereUuid('tenderId')->name('tender.evaluation.configure');
        Route::post('tenders/{tenderId}/evaluation-configurations/commands:amend', AmendTenderEvaluationCriteriaController::class)
            ->whereUuid('tenderId')->name('tender.evaluation.criteria-amend');
        Route::post('tenders/{tenderId}/bid-revisions', ReviseSealedTenderBidController::class)
            ->whereUuid('tenderId')->name('tender.bids.revise');
        Route::post('tenders/{tenderId}/commands:extend-deadline', ExtendTenderDeadlineController::class)
            ->whereUuid('tenderId')->name('tender.deadline.extend');
        Route::post('tenders/{tenderId}/commands:extend-clarification-deadline', ExtendTenderQuestionDeadlineController::class)
            ->whereUuid('tenderId')->name('tender.clarification-deadline.extend');
        Route::post('tenders/{tenderId}/bids/{bidId}/committee-clarifications', CreateTenderCommitteeClarificationRequestController::class)
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.bidder-clarifications.request');
        Route::get('tenders/{tenderId}/committee-clarifications/history', ReadTenderCommitteeClarificationHistoryController::class)
            ->whereUuid('tenderId')->name('tender.bidder-clarifications.history');
        Route::get('tenders/{tenderId}/bids/{bidId}/team-members/{memberId}/cv', DownloadTenderBidTeamCvController::class)
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('memberId')->name('tender.bid-team.cv.download');
        Route::get('tenders/{tenderId}/bids/{bidId}/technical-document', DownloadTenderTechnicalBidDocumentController::class)
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.technical-bid.download');
        Route::post('tenders/{tenderId}/committee-clarifications/{requestId}/responses', SubmitTenderCommitteeClarificationResponseController::class)
            ->whereUuid('tenderId')->whereUuid('requestId')->name('tender.bidder-clarifications.responses.store');
        Route::get('tenders/{tenderId}/committee-clarifications/mine', ReadMyTenderCommitteeClarificationsController::class)
            ->whereUuid('tenderId')->name('tender.bidder-clarifications.mine');
        Route::post('tenders/{tenderId}/bids/draft/evidence', UploadSealedTenderBidEvidenceController::class)
            ->whereUuid('tenderId')->name('tender.bids.evidence.upload');
        Route::get('tenders/{tenderId}/bids/my', ReadMySealedTenderBidController::class)
            ->whereUuid('tenderId')->name('tender.bids.mine');
        Route::get('tenders/{tenderId}/bids/my/evidence/{fileVersionId}/download', DownloadOwnTenderBidDraftEvidenceController::class)
            ->whereUuid('tenderId')->whereUuid('fileVersionId')->name('tender.bids.mine.evidence.download');
        Route::get('tenders/{tenderId}/bids/{bidId}/alternatives', [TenderAlternativeOptionsController::class, 'index'])
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.alternatives.index');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives', [TenderAlternativeOptionsController::class, 'store'])
            ->whereUuid('tenderId')->whereUuid('bidId')->name('tender.alternatives.store');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/evidence', [TenderAlternativeOptionsController::class, 'evidence'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.evidence.upload');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:submit', [TenderAlternativeOptionsController::class, 'submit'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.submit');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:delete', [TenderAlternativeOptionsController::class, 'destroy'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.delete');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:request-committee-review', [TenderAlternativeOptionsController::class, 'requestCommitteeReview'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.request-review');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/committee-assessments', [TenderAlternativeOptionsController::class, 'assess'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.assessments.store');
        Route::post('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/commands:decide', [TenderAlternativeOptionsController::class, 'decide'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->name('tender.alternatives.decide');
        Route::get('tenders/{tenderId}/bids/{bidId}/alternatives/{alternativeId}/evidence/{fileVersionId}/content', [TenderAlternativeOptionsController::class, 'content'])
            ->whereUuid('tenderId')->whereUuid('bidId')->whereUuid('alternativeId')->whereUuid('fileVersionId')->name('tender.alternatives.evidence.content');
    });
});

Route::prefix('internal/bff')->middleware(RequireBffSharedSecret::class)->group(function (): void {
    Route::post('authorization-transactions', [BffAuthorizationTransactionController::class, 'create']);
    Route::post('authorization-transactions/{opaqueHandle}/consume', [BffAuthorizationTransactionController::class, 'consume'])
        ->where('opaqueHandle', '[A-Za-z0-9_-]+');
    Route::post('sessions', [BffSessionController::class, 'create'])->middleware('auth:api');
    Route::get('sessions/{opaqueHandle}/credentials', [BffSessionController::class, 'credentials']);
    Route::get('sessions/{opaqueHandle}', [BffSessionController::class, 'show']);
    Route::put('sessions/{opaqueHandle}', [BffSessionController::class, 'update']);
    Route::delete('sessions/{opaqueHandle}', [BffSessionController::class, 'destroy']);
});
