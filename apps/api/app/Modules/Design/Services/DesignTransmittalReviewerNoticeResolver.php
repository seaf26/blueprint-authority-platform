<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignTransmittalRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;

final readonly class DesignTransmittalReviewerNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'design.transmittal.reviewer-assigned';

    private const REVIEWER_ROLE = 'owner-technical-reviewer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ProjectReadReferenceReader $projects,
        private DesignTransmittalRepository $transmittals,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $project = $this->projects->find($projectId);
        if ($account === null || $project === null || $project->ownerCompanyId === null
            || $account->company_id !== $project->ownerCompanyId) {
            return null;
        }
        if (! $this->authority->customerAccountCanPerformProjectAction(
            $recipientAccountId,
            'design.workspace.read',
            $projectId,
            AppointmentRequirement::None,
            [self::REVIEWER_ROLE],
            phase: 'Design',
        )) {
            return null;
        }
        $transmittal = $this->transmittals->findAssignedReceivedForReviewer($projectId, $sourceId, $recipientAccountId);
        if ($transmittal === null || (int) $transmittal->business_revision !== $businessVersion) {
            return null;
        }

        return [
            'code' => 'design-transmittal-review-assigned',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/design/review?transmittalId='.rawurlencode($sourceId),
        ];
    }
}
