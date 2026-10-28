<?php

namespace App\Modules\IdentityAccess\DTOs;

final readonly class CreateCompany
{
    /** @param list<string> $types */
    public function __construct(public string $id, public string $label, public array $types) {}
}
