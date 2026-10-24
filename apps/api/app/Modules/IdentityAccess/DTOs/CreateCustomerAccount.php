<?php

namespace App\Modules\IdentityAccess\DTOs;

final readonly class CreateCustomerAccount
{
    public function __construct(public string $id, public string $companyId, public string $label) {}
}
