<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\PlatformTenderSetupAuthorityAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class RevokePlatformTenderSetupAuthorityController extends Controller
{
    public function __invoke(string $grantId, Request $request, PlatformTenderSetupAuthorityAdministration $administration): JsonResponse
    {
        $body = $request->json()->all();
        if ($request->query->all() !== [] || array_diff(array_keys($body), ['reason']) !== []) {
            throw ValidationException::withMessages(['body' => ['Unknown fields are not accepted.']]);
        }
        $input = Validator::make($body, ['reason' => ['required', 'string', 'min:1', 'max:1000']])->validate();
        $user = $request->user();
        abort_unless($user instanceof User, 403, 'A current active Platform account is required.');

        $grant = $administration->revoke($user, $grantId, $input['reason']);

        return response()->json([
            'data' => [
                'id' => $grant->id,
                'target_customer_account_id' => $grant->customer_account_id,
                'role_id' => $grant->role_id,
                'permission_ids' => $grant->permission_ids,
                'scope' => ['kind' => $grant->scope_kind, 'company_id' => $grant->scope_company_id],
                'status' => $grant->status,
                'record_version' => $grant->record_version,
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => $grant->record_version],
        ]);
    }
}
