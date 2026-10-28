<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\ContractReadRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;

final readonly class ListScopedContracts
{
    public function __construct(
        private ContractReadRepository $contracts,
        private CurrentCustomerAuthority $authority,
        private ReadScopedContract $readContract,
    ) {}

    /** @return list<array{contract_id:string,business_version:int,state:string,programme_status:string,site_activation:string}>|null */
    public function execute(User $user, string $projectId): ?array
    {
        if (! $this->authority->canReadProject($user, $projectId)) {
            return null;
        }

        $visible = [];
        foreach ($this->contracts->forProject($projectId) as $contract) {
            $projection = $this->readContract->execute($user, $contract->id);
            if ($projection !== null) {
                $visible[] = $projection;
            }
        }

        return $visible;
    }
}
