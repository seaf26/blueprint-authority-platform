<?php

namespace App\Modules\CompanySubscriptions\Http\Middleware;

use App\Models\User;
use App\Modules\CompanySubscriptions\Services\CompanyMutationEntitlement;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final readonly class RequireCompanyMutationEntitlement
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private CompanyMutationEntitlement $entitlements,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user('api') ?? $request->user();
        if (! $user instanceof User) {
            return response()->json([
                'error' => ['code' => 'FORBIDDEN', 'message' => 'An active company account is required.', 'retryable' => false],
            ], 403);
        }

        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return response()->json([
                'error' => ['code' => 'FORBIDDEN', 'message' => 'An active company account is required.', 'retryable' => false],
            ], 403);
        }

        $entitlement = $this->entitlements->forCompany($account->company_id);
        if (! $entitlement->allowsContractSiteMutation) {
            return response()->json([
                'error' => [
                    'code' => 'COMPANY_SUBSCRIPTION_REQUIRED',
                    'message' => 'An active company subscription is required for this operation.',
                    'retryable' => false,
                    'recovery_path' => '/dashboard/billing',
                ],
            ], 403);
        }

        return $next($request);
    }
}
