<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationInboxAccessResolver;

final readonly class ProjectNotificationResolverRegistry
{
    /** @param iterable<ProjectNotificationSourceResolver> $resolvers */
    public function __construct(private iterable $resolvers) {}

    public function forSource(string $sourceType): ?ProjectNotificationSourceResolver
    {
        foreach ($this->resolvers as $resolver) {
            if ($resolver->sourceType() === $sourceType) {
                return $resolver;
            }
        }

        return null;
    }

    public function canReadInbox(string $projectId, string $recipientAccountId): bool
    {
        foreach ($this->resolvers as $resolver) {
            if ($resolver instanceof ProjectNotificationInboxAccessResolver
                && $resolver->canReadInbox($projectId, $recipientAccountId)) {
                return true;
            }
        }

        return false;
    }
}
