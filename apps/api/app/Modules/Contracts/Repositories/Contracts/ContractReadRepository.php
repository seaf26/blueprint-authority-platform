<?php

namespace App\Modules\Contracts\Repositories\Contracts;

use App\Modules\Contracts\Models\Contract;
use Illuminate\Database\Eloquent\Collection;

interface ContractReadRepository
{
    public function find(string $contractId): ?Contract;

    /** @return Collection<int,Contract> */
    public function forProject(string $projectId): Collection;
}
