<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\DTOs\NarrowScopedAccessGrant;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class NarrowScopedAccessGrantController extends Controller
{
    public function __invoke(string $grantId, Request $request, CurrentCustomerAuthority $authority, ScopedAccessGrantService $grants): JsonResponse
    {
        $body = $request->json()->all();
        $allowed = ['expected_record_version', 'permission_ids', 'effective_from', 'effective_until', 'reason'];
        if ($request->query->all() !== [] || array_diff(array_keys($body), $allowed) !== []) {
            throw ValidationException::withMessages(['body' => ['Unknown fields are not accepted.']]);
        }
        $input = Validator::make($body, [
            'expected_record_version' => ['required', 'integer', 'min:1'],
            'permission_ids' => ['required', 'array', 'min:1', 'distinct:strict'],
            'permission_ids.*' => ['required', 'string', 'min:1', 'max:128'],
            'effective_from' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'effective_until' => ['required', 'date_format:Y-m-d\\TH:i:sP', 'after:effective_from'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
        ])->validate();

        $user = $request->user();
        $actor = $user instanceof User ? $authority->customerAccountFor($user) : null;
        if (! $user instanceof User || $actor === null) {
            return $this->error('UNSUPPORTED_PRINCIPAL', 'Current active customer authority is required.', 403);
        }

        try {
            $grant = $grants->narrow(new NarrowScopedAccessGrant(
                $grantId,
                $actor->id,
                (int) $input['expected_record_version'],
                $input['permission_ids'],
                Carbon::parse($input['effective_from']),
                Carbon::parse($input['effective_until']),
                $input['reason'],
                (string) $request->ip(),
                (int) $user->getAuthIdentifier(),
            ));
        } catch (DomainException) {
            return $this->error('GRANT_NOT_AVAILABLE', 'The scoped grant cannot be changed by this request.', 404);
        }

        return response()->json(['data' => $this->projection($grant), 'meta' => $this->metadata($grant->record_version)])
            ->header('Cache-Control', 'private, no-store');
    }

    /** @return array<string,mixed> */
    private function projection(\App\Modules\IdentityAccess\Models\ScopedAccessGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'target_account_id' => $grant->customer_account_id,
            'company_id' => $grant->company_id,
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'scope' => $this->scope($grant),
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => $grant->effective_until->toIso8601String(),
            'status' => $grant->status,
            'record_version' => $grant->record_version,
            'grant_version' => $grant->grant_version,
        ];
    }

    /** @return array<string,string> */
    private function scope(\App\Modules\IdentityAccess\Models\ScopedAccessGrant $grant): array
    {
        return match ($grant->scope_kind) {
            'company' => ['kind' => 'company', 'company_id' => (string) $grant->scope_company_id],
            'project' => ['kind' => 'project', 'project_id' => (string) $grant->scope_project_id],
            'tender' => ['kind' => 'tender', 'project_id' => (string) $grant->scope_project_id, 'tender_id' => (string) $grant->scope_tender_id],
            'contract' => ['kind' => 'contract', 'project_id' => (string) $grant->scope_project_id, 'contract_id' => (string) $grant->scope_contract_id],
            default => [],
        };
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function metadata(int $version): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => $version];
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => $this->metadata(1),
        ], $status)->header('Cache-Control', 'private, no-store');
    }
}
