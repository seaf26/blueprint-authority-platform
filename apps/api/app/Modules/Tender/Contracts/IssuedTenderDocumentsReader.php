<?php

namespace App\Modules\Tender\Contracts;

use App\Models\User;

interface IssuedTenderDocumentsReader
{
    /** @return array<string,mixed> */
    public function execute(User $user, string $tenderId): array;
}
