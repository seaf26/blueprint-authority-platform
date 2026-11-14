<?php

namespace App\Modules\ProjectNotifications\Contracts;

interface ProjectNotificationEventSourceResolver extends ProjectNotificationSourceResolver
{
    /**
     * Re-resolve the source against the exact committed transition event.
     *
     * @return array{code:string,targetPath:string}|null
     */
    public function resolveForEvent(
        string $projectId,
        string $sourceId,
        int $businessVersion,
        string $recipientAccountId,
        string $sourceEventId,
    ): ?array;
}
