<?php

namespace App\Modules\ProjectNotifications\Contracts;

use App\Models\User;

interface ProjectNotificationLister
{
    /** @return array{status:string,items:list<array{id:string,code:string,targetPath:string,readAt:mixed,occurredAt:mixed}>} */
    public function list(User $user, string $projectId): array;
}
