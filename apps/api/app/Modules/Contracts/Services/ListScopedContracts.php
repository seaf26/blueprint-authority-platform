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
        $canReadProject = $this->authority->canReadProject($user, $projectId);

        // Each Contract is still checked on its own, so a person with only Contract-level access
        // (for example the Contractor or the Quantity Surveyor) sees just the Contracts they work on.
        $visible = [];
        foreach ($this->contracts->forProject($projectId) as $contract) {
            $projection = $this->readContract->execute($user, $contract->id);
            if ($projection !== null) {
                $visible[] = $projection;
            }
        }

        // Without project access, an empty list would still confirm the project exists.
        if (! $canReadProject && $visible === []) {
            return null;
        }

        return $visible;
    }
}
