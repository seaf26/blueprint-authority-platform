<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignConceptApprovalRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;

final readonly class DesignConceptDecisionNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'design.concept.decision-recorded';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspace,
        private DesignConceptApprovalRepository $concepts,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $submission = $this->concepts->findSubmission($projectId, $sourceId);
        $decision = $this->concepts->findDecisionForSubmission($sourceId);
        if ($account === null || $submission === null || $decision === null
            || $submission['submitted_by_customer_account_id'] !== $recipientAccountId
            || $account->company_id !== $submission['submitted_by_company_id']
            || (int) $submission['business_version'] !== $businessVersion
            || $decision['file_version_id'] !== $submission['file_version_id']
            || (int) $decision['business_version'] !== $businessVersion
            || ! in_array($decision['decision'], ['approved', 'revise'], true)
            || ! $this->workspace->customerAccountCanRead($recipientAccountId, $projectId, ['architectural'])) {
            return null;
        }

        return [
            'code' => $decision['decision'] === 'approved'
                ? 'design-concept-approved'
                : 'design-concept-returned-for-revision',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/design#design-concept-approvals',
        ];
    }
}
