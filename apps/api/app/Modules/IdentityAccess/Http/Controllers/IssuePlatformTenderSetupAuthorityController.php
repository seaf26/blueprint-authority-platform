<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\PlatformTenderSetupAuthorityAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class IssuePlatformTenderSetupAuthorityController extends Controller
{
    public function __invoke(Request $request, PlatformTenderSetupAuthorityAdministration $administration): JsonResponse
    {
        $input = $this->validatedBody($request, ['target_customer_account_id', 'reason', 'effective_until'], [
            'target_customer_account_id' => ['required', 'uuid'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
            'effective_until' => ['required', 'date_format:Y-m-d\\TH:i:sP', 'after:now'],
        ]);
        $user = $request->user();
        abort_unless($user instanceof User, 403, 'A current active Platform account is required.');

        $grant = $administration->issue(
            $user,
            $input['target_customer_account_id'],
            $input['reason'],
            Carbon::parse($input['effective_until']),
        );

        return response()->json([
            'data' => [
                'id' => $grant->id,
                'target_customer_account_id' => $grant->customer_account_id,
                'role_id' => $grant->role_id,
                'permission_ids' => $grant->permission_ids,
                'scope' => ['kind' => $grant->scope_kind, 'company_id' => $grant->scope_company_id],
                'effective_from' => $grant->effective_from->toIso8601String(),
                'effective_until' => $grant->effective_until->toIso8601String(),
                'status' => $grant->status,
                'record_version' => $grant->record_version,
            ],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => $grant->record_version],
        ], 201);
    }

    /** @param list<string> $allowedKeys
     * @param  array<string,list<string>>  $rules
     * @return array<string,string>
     */
    private function validatedBody(Request $request, array $allowedKeys, array $rules): array
    {
        $body = $request->json()->all();
        if ($request->query->all() !== [] || array_diff(array_keys($body), $allowedKeys) !== []) {
            throw ValidationException::withMessages(['body' => ['Unknown fields are not accepted.']]);
        }

        /** @var array<string,string> $validated */
        $validated = Validator::make($body, $rules)->validate();

        return $validated;
    }
}
