<?php

namespace App\Modules\Tender\Contracts;

interface TenderClarificationEmailGateway
{
    public function queue(TenderClarificationMessage $message): void;
}
