<?php

namespace App\Modules\ProjectNotifications\Contracts;

use App\Models\User;

interface ProjectNotificationLister
{
    /**
     * @phpstan-impure The result depends on current access and may change between polls.
     *
     * @return array{status:'ready'|'inaccessible',items:list<array{id:string,code:string,targetPath:string,readAt:mixed,occurredAt:mixed}>}
     */
    public function list(User $user, string $projectId): array;
}
