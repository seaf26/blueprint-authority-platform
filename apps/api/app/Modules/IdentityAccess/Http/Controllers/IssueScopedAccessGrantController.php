<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\DTOs\IssueScopedAccessGrant;
use App\Modules\IdentityAccess\Exceptions\ScopedGrantCommandConflict;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use App\Modules\IdentityAccess\Services\ScopedAccessGrantService;
use DomainException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

final class IssueScopedAccessGrantController extends Controller
{
    public function __invoke(Request $request, CurrentCustomerAuthority $authority, ScopedAccessGrantService $grants): JsonResponse
    {
        $body = $request->json()->all();
        $allowed = ['target_account_id', 'role_id', 'permission_ids', 'scope', 'effective_from', 'effective_until', 'context', 'restrictions', 'reason'];
        if ($request->query->all() !== [] || array_diff(array_keys($body), $allowed) !== []) {
            throw ValidationException::withMessages(['body' => ['Unknown fields are not accepted.']]);
        }
        $idempotencyKey = Validator::make(
            ['idempotency_key' => $request->header('Idempotency-Key')],
            ['idempotency_key' => ['required', 'uuid']],
        )->validate()['idempotency_key'];

        $input = Validator::make($body, [
            'target_account_id' => ['required', 'uuid'],
            'role_id' => ['required', 'string', 'min:1', 'max:96'],
            'permission_ids' => ['required', 'array', 'min:1', 'distinct:strict'],
            'permission_ids.*' => ['required', 'string', 'min:1', 'max:128'],
            'scope' => ['required', 'array'],
            'scope.kind' => ['required', 'in:company,project,tender,contract'],
            'scope.company_id' => ['sometimes', 'uuid'],
            'scope.project_id' => ['sometimes', 'uuid'],
            'scope.tender_id' => ['sometimes', 'uuid'],
            'scope.contract_id' => ['sometimes', 'uuid'],
            'effective_from' => ['required', 'date_format:Y-m-d\\TH:i:sP'],
            'effective_until' => ['required', 'date_format:Y-m-d\\TH:i:sP', 'after:effective_from'],
            'context' => ['sometimes', 'array'],
            'restrictions' => ['required', 'array'],
            'reason' => ['required', 'string', 'min:1', 'max:1000'],
        ])->validate();

        $scopeInput = $input['scope'];
        $scopeKeys = match ($scopeInput['kind']) {
            'company' => ['kind', 'company_id'],
            'project' => ['kind', 'project_id'],
            'tender' => ['kind', 'project_id', 'tender_id'],
            'contract' => ['kind', 'project_id', 'contract_id'],
            default => throw ValidationException::withMessages(['scope.kind' => ['The scope kind is unsupported.']]),
        };
        if (array_diff(array_keys($scopeInput), $scopeKeys) !== [] || array_diff($scopeKeys, array_keys($scopeInput)) !== []) {
            throw ValidationException::withMessages(['scope' => ['Scope fields must match the selected scope kind exactly.']]);
        }
        try {
            $scope = ScopedGrantScope::fromStored(
                $scopeInput['kind'],
                $scopeInput['company_id'] ?? null,
                $scopeInput['project_id'] ?? null,
                $scopeInput['tender_id'] ?? null,
                $scopeInput['contract_id'] ?? null,
            );
        } catch (DomainException) {
            throw ValidationException::withMessages(['scope' => ['The scope is invalid.']]);
        }

        $user = $request->user();
        $actor = $user instanceof User ? $authority->customerAccountFor($user) : null;
        if (! $user instanceof User || $actor === null) {
            return $this->error('UNSUPPORTED_PRINCIPAL', 'Current active customer authority is required.', 403);
        }

        try {
            $grant = $grants->issue(new IssueScopedAccessGrant(
                $idempotencyKey,
                $input['target_account_id'],
                $input['role_id'],
                $input['permission_ids'],
                $scope,
                Carbon::parse($input['effective_from']),
                Carbon::parse($input['effective_until']),
                $actor->id,
                $input['context'] ?? [],
                $input['restrictions'],
                $input['reason'],
                (string) $request->ip(),
                (int) $user->getAuthIdentifier(),
            ));
        } catch (ScopedGrantCommandConflict) {
            return $this->error('GRANT_COMMAND_CONFLICT', 'This grant command identifier has already been used.', 409);
        } catch (DomainException) {
            return $this->error('GRANT_NOT_AVAILABLE', 'The scoped grant cannot be issued by this request.', 404);
        }

        return response()->json(['data' => $this->projection($grant), 'meta' => $this->metadata($grant->record_version)], 201)
            ->header('Cache-Control', 'private, no-store');
    }

    /** @return array<string,mixed> */
    private function projection(ScopedAccessGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'target_account_id' => $grant->customer_account_id,
            'company_id' => $grant->company_id,
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'scope' => match ($grant->scope_kind) {
                'company' => ['kind' => 'company', 'company_id' => (string) $grant->scope_company_id],
                'project' => ['kind' => 'project', 'project_id' => (string) $grant->scope_project_id],
                'tender' => ['kind' => 'tender', 'project_id' => (string) $grant->scope_project_id, 'tender_id' => (string) $grant->scope_tender_id],
                'contract' => ['kind' => 'contract', 'project_id' => (string) $grant->scope_project_id, 'contract_id' => (string) $grant->scope_contract_id],
                default => [],
            },
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
            'effective_from' => $grant->effective_from->toIso8601String(),
            'effective_until' => $grant->effective_until->toIso8601String(),
            'status' => $grant->status,
            'record_version' => $grant->record_version,
            'grant_version' => $grant->grant_version,
        ];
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
