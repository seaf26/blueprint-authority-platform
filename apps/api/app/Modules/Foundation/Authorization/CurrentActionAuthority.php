<?php

namespace App\Modules\Foundation\Authorization;

use App\Models\User;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Contracts\Auth\Factory as AuthFactory;

/**
 * Adapts the authenticated Passport API user and Identity Access's current database grants.
 *
 * Identity Access retains ownership of users, customer accounts, and grant persistence.
 */
final readonly class CurrentActionAuthority
{
    public function __construct(
        private AuthFactory $auth,
        private CurrentCustomerAuthority $customers,
        private ScopedAccessGrantRepository $grants,
    ) {}

    public function resolve(): ?CurrentActionAuthorization
    {
        $user = $this->auth->guard('api')->user();

        if (! $user instanceof User) {
            return null;
        }

        $account = $this->customers->customerAccountFor($user);

        if ($account === null) {
            return null;
        }

        $actor = new CurrentActor($account->id, $account->company_id, 'customer-user');

        return new CurrentActionAuthorization($actor, $this->actionGrantsFor($actor));
    }

    /**
     * @return list<ActionGrant>
     */
    private function actionGrantsFor(CurrentActor $actor): array
    {
        $actionGrants = [];

        foreach ($this->grants->activeForCustomerAccountAt($actor->actorId, now()) as $grant) {
            $scope = $this->actionScopeFor($grant->scope_kind, $grant->company_id, $grant->scope_project_id, $grant->scope_contract_id);

            if ($scope === null
                || $grant->customer_account_id !== $actor->actorId
                || $grant->status !== 'active'
                || $grant->revoked_at !== null) {
                continue;
            }

            $actionGrants[] = new ActionGrant(
                $grant->id,
                $grant->customer_account_id,
                $grant->company_id,
                $scope,
                $grant->status,
                $grant->permission_ids,
            );
        }

        return $actionGrants;
    }

    private function actionScopeFor(
        string $kind,
        string $companyId,
        ?string $projectId,
        ?string $contractId,
    ): ?ActionScope {
        return match ($kind) {
            'project' => $projectId === null ? null : new ActionScope($projectId, $companyId),
            'contract' => $projectId === null || $contractId === null ? null : new ActionScope($projectId, $companyId, $contractId),
            default => null,
        };
    }
}
