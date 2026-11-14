<?php

namespace App\Modules\Design\Services;

use App\Modules\Design\Repositories\Contracts\DesignCommentRepository;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationEventSourceResolver;

final readonly class DesignCommentReviewActionNoticeResolver implements ProjectNotificationEventSourceResolver
{
    public const SOURCE_TYPE = 'design.comment.review-action';

    private const OWNER_REVIEWER = 'owner-technical-reviewer';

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
        $comment = $this->comments->findCommentForProject($projectId, $sourceId);
        $discipline = $comment['discipline'] ?? null;
        if ($account === null || $comment === null || ! is_string($discipline)
            || (int) $comment['business_revision'] !== $businessVersion
            || ! $this->comments->isLatestTransitionEvent($projectId, $sourceId, $sourceEventId)
            || $comment['assigned_engineer_customer_account_id'] === $comment['assigned_reviewer_customer_account_id']) {
            return null;
        }

        if ($comment['state'] === 'resolved'
            && $comment['assigned_reviewer_customer_account_id'] === $recipientAccountId
            && ($this->authority->customerAccountCanPerformProjectAction(
                $recipientAccountId,
                'design.comment.close',
                $projectId,
                AppointmentRequirement::None,
                [self::OWNER_REVIEWER],
                phase: 'Design',
                designDisciplines: [$discipline],
            ) || $this->authority->customerAccountCanPerformProjectAction(
                $recipientAccountId,
                'design.comment.dispute',
                $projectId,
                AppointmentRequirement::None,
                [self::OWNER_REVIEWER],
                phase: 'Design',
                designDisciplines: [$discipline],
            ))) {
            return $this->target($projectId, $sourceId, 'design-comment-ready-for-review');
        }

        if ($comment['state'] === 'disputed'
            && $comment['assigned_engineer_customer_account_id'] === $recipientAccountId
            && $this->authority->customerAccountCanPerformProjectAction(
                $recipientAccountId,
                'design.comment.respond',
                $projectId,
                AppointmentRequirement::Design,
                [self::CONSULTANT_ENGINEER],
                phase: 'Design',
                designDisciplines: [$discipline],
            )) {
            return $this->target($projectId, $sourceId, 'design-comment-returned');
        }

        return null;
    }

    /** @return array{code:string,targetPath:string} */
    private function target(string $projectId, string $commentId, string $code): array
    {
        return [
            'code' => $code,
            'targetPath' => '/dashboard/projects/'.rawurlencode($projectId).'/design/comments/'.rawurlencode($commentId),
        ];
    }
}
