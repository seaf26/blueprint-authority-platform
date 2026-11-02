<?php

namespace App\Modules\Tender\Services;

use App\Modules\Tender\Contracts\TenderClarificationEmailGateway;
use App\Modules\Tender\Contracts\TenderClarificationMessage;

final class OutboxTenderClarificationEmailGateway implements TenderClarificationEmailGateway
{
    public function queue(TenderClarificationMessage $message): void
    {
        // The request service has already persisted the transactional outbox event.
        // This intentionally has no provider configuration, network client, or live dispatch path.
    }
}
