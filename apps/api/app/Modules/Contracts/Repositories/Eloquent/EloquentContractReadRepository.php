<?php

namespace App\Modules\Contracts\Repositories\Eloquent;

use App\Modules\Contracts\Models\Contract;
use App\Modules\Contracts\Repositories\Contracts\ContractReadRepository;
use Illuminate\Database\Eloquent\Collection;

final readonly class EloquentContractReadRepository implements ContractReadRepository
{
    public function find(string $contractId): ?Contract
    {
        return Contract::query()->find($contractId);
    }

    public function forProject(string $projectId): Collection
    {
        return Contract::query()->where('project_id', $projectId)->orderBy('id')->get();
    }
}
