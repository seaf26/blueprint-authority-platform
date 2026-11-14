<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignDecisionRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;

final readonly class DesignRevisionCeoDecisionNoticeResolver implements ProjectNotificationEventSourceResolver
{
    public const SOURCE_TYPE = 'design.revision.ceo-decision';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignWorkspaceAccess $workspace,
        private DesignDecisionRepository $decisions,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        return null;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolveForEvent(
        string $projectId,
        string $sourceId,
        int $businessVersion,
        string $recipientAccountId,
        string $sourceEventId,
    ): ?array {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $source = $this->decisions->ceoDecisionNoticeSource($projectId, $sourceId);
        if ($account === null || $source === null
            || ! in_array($source['decision'], ['approved', 'rejected'], true)
            || ! is_string($source['discipline'])
            || ! is_string($source['event_id'])
            || $source['event_id'] !== $sourceEventId
            || (int) $source['source_business_version'] !== $businessVersion
            || (int) $source['business_revision'] !== $businessVersion
            || (int) $source['submitted_business_version'] < 1
            || (int) $source['submitted_business_version'] > $businessVersion
            || (int) $source['result_record_version'] !== (int) $source['record_version']
            || $source['submitted_file_version_id'] !== $source['file_version_id']
            || $source['submitted_by_customer_account_id'] !== $recipientAccountId
            || $account->company_id !== $source['submitted_by_company_id']
            || ! $this->workspace->customerAccountCanRead($recipientAccountId, $projectId, [$source['discipline']])) {
            return null;
        }

        return [
            'code' => $source['decision'] === 'approved'
                ? 'design-revision-ceo-approved'
                : 'design-revision-ceo-rejected',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/design/drawings/'.rawurlencode($source['drawing_id']).'/revisions#revision-'.rawurlencode($sourceId),
        ];
    }
}
