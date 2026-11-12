<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;

final readonly class DesignCommentAssignmentNoticeResolver implements ProjectNotificationSourceResolver
{
    public const SOURCE_TYPE = 'design.comment.assignment';

    private const CONSULTANT_ENGINEER = 'consultant-discipline-engineer';

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private DesignCommentRepository $comments,
    ) {}

    public function sourceType(): string
    {
        return self::SOURCE_TYPE;
    }

    /** @return array{code:string,targetPath:string}|null */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array
    {
        $account = $this->authority->activeCustomerAccountForId($recipientAccountId);
        $comment = $this->comments->findCommentForProject($projectId, $sourceId);
        $discipline = $comment['discipline'] ?? null;
        if ($account === null || $comment === null || ! is_string($discipline)
            || $comment['assigned_engineer_customer_account_id'] !== $recipientAccountId
            || $comment['state'] !== 'open'
            || (int) $comment['business_revision'] !== $businessVersion
            || ! $this->authority->customerAccountCanPerformProjectAction(
                $recipientAccountId,
                'design.comment.respond',
                $projectId,
                AppointmentRequirement::Design,
                [self::CONSULTANT_ENGINEER],
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
            return null;
        }

        return [
            'code' => 'design-comment-assigned',
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/design/comments/'.rawurlencode($sourceId),
        ];
    }
}
