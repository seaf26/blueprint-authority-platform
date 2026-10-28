<?php

namespace App\Modules\Foundation\Services;

use App\Modules\Foundation\Events\WorkflowOutboxMessagePublished;

interface WorkflowOutboxEventBus
{
    public function publish(WorkflowOutboxMessagePublished $event): void;
}
