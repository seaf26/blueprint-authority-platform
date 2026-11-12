<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class CurrentCustomerController extends Controller
{
    public function __invoke(Request $request, CurrentCustomerAuthority $authority): JsonResponse
    {
        $user = $request->user();
        $customerAccount = $user instanceof User ? $authority->customerAccountFor($user) : null;

        if ($customerAccount === null) {
            return $this->unsupportedPrincipal();
        }

        return response()->json([
            'data' => [
                'id' => $customerAccount->id,
                'label' => $customerAccount->label,
                'company_id' => $customerAccount->company_id,
                'company_types' => $customerAccount->company->company_types,
                'record_version' => $customerAccount->record_version,
            ],
            'meta' => $this->metadata($customerAccount),
        ]);
    }

    private function unsupportedPrincipal(): JsonResponse
    {
        return response()->json([
            'error' => [
                'code' => 'UNSUPPORTED_PRINCIPAL',
                'message' => 'This principal is not supported.',
                'retryable' => false,
            ],
            'meta' => $this->metadata(),
        ], 403);
    }

    /** @return array{correlation_id: string, data_as_of: string, source_version: int} */
    private function metadata(?CustomerAccount $customerAccount = null): array
    {
        return [
            'correlation_id' => (string) Str::uuid(),
            'data_as_of' => now()->toIso8601String(),
            'source_version' => $customerAccount === null ? 1 : $customerAccount->record_version,
        ];
    }
}
