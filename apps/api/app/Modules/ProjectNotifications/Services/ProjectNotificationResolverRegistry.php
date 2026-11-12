<?php

namespace App\Modules\ProjectNotifications\Services;

use App\Modules\ProjectNotifications\Contracts\ProjectNotificationSourceResolver;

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
}
