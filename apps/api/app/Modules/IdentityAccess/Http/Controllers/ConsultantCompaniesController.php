<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Active Consultant companies an Owner can choose from when appointing a Design or Execution Consultant. */
final class ConsultantCompaniesController extends Controller
{
    public function __invoke(Request $request, CurrentCustomerAuthority $authority): JsonResponse
    {
        $user = $request->user();
        $account = $user instanceof User ? $authority->customerAccountFor($user) : null;
        if ($account === null || ! in_array('Owner', $account->company->company_types, true)) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'An Owner company account is required.', 'retryable' => false]], 403)
                ->header('Cache-Control', 'private, no-store');
        }

        $items = DB::table('companies')->where('status', 'active')->where('company_types', 'like', '%"Consultant"%')
            ->orderBy('label')->limit(500)->get(['id', 'label'])
            ->map(static fn (object $row): array => ['company_id' => $row->id, 'label' => $row->label])->all();

        return response()->json([
            'data' => ['items' => $items],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ])->header('Cache-Control', 'private, no-store');
    }
}
