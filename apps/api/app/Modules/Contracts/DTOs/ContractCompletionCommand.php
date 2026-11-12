<?php

namespace App\Modules\Contracts\DTOs;

interface ContractCompletionCommand
{
    public function action(): string;

    /** @return array<string,mixed> */
    public function facts(): array;
}
