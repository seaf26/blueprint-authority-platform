<?php

namespace App\Modules\ProjectNotifications\Contracts;

interface ProjectNotificationSourceResolver
{
    public function sourceType(): string;

    /** Re-resolve the source, recipient authority, and fixed destination.
     * @return array{code:string,targetPath:string}|null
     */
    public function resolve(string $projectId, string $sourceId, int $businessVersion, string $recipientAccountId): ?array;
}
