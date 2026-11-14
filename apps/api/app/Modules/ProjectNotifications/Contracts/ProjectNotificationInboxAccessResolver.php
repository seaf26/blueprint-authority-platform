<?php

namespace App\Modules\ProjectNotifications\Contracts;

interface ProjectNotificationInboxAccessResolver
{
    public function canReadInbox(string $projectId, string $recipientAccountId): bool;
}
