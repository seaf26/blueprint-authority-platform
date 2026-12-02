<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\CompanyRoleAssignmentOptions;
use App\Modules\IdentityAccess\Services\ManageCompanyInvitations;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class CompanyInvitationsController extends Controller
{
    /** Company administrators list their own company; platform administrators pass ?company_id=. */
    public function index(Request $request, ManageCompanyInvitations $invitations): JsonResponse
    {
        $companyId = $request->query('company_id');
        if ($companyId !== null && (! is_string($companyId) || ! Str::isUuid($companyId))) {
            return $this->error('INVALID_REQUEST', 'company_id must be a UUID.', 422);
        }
        $result = $invitations->list($this->user($request), $companyId);

        return $result['status'] === 'ok'
            ? $this->ok(['items' => $result['items'] ?? []])
            : $this->error('FORBIDDEN', 'A current company or Platform administrator account is required.', 403);
    }

    /** Accounts of the caller's own company (company administrators only). */
    public function members(Request $request, ManageCompanyInvitations $invitations): JsonResponse
    {
        $result = $invitations->members($this->user($request));

        return $result['status'] === 'ok'
            ? $this->ok(['items' => $result['items'] ?? []])
            : $this->error('FORBIDDEN', 'A current company administrator account is required.', 403);
    }

    /** Lists a company administrator chooses from when giving a colleague a role. */
    public function roleAssignmentOptions(Request $request, CompanyRoleAssignmentOptions $options): JsonResponse
    {
        $result = $options->read($this->user($request));

        return $result['status'] === 'ok'
            ? $this->ok($result['data'])
            : $this->error('FORBIDDEN', 'A current company administrator account is required.', 403);
    }

    public function store(Request $request, ManageCompanyInvitations $invitations): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['email', 'account_label', 'capabilities']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'email' => ['required', 'string', 'max:255', 'email'],
            'account_label' => ['required', 'string', 'max:255'],
            'capabilities' => ['sometimes', 'array', 'max:2'],
            'capabilities.*' => ['string', 'distinct'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }

        return $this->respond($invitations->invite($this->user($request), $body['email'], $body['account_label'], array_values($body['capabilities'] ?? [])), 201);
    }

    public function resend(Request $request, string $invitationId, ManageCompanyInvitations $invitations): JsonResponse
    {
        return $this->respond($invitations->resend($this->user($request), $invitationId), 201);
    }

    public function revoke(Request $request, string $invitationId, ManageCompanyInvitations $invitations): JsonResponse
    {
        $result = $invitations->revoke($this->user($request), $invitationId);

        return $result['status'] === 'revoked'
            ? $this->ok(['invitation_id' => $invitationId, 'status' => 'revoked'])
            : $this->respond($result, 200);
    }

    /** @param array{status:string,data?:array<string,mixed>} $result */
    private function respond(array $result, int $createdStatus): JsonResponse
    {
        return match ($result['status']) {
            'created' => $this->ok($result['data'] ?? [], $createdStatus),
            'denied' => $this->error('FORBIDDEN', 'A current company or Platform administrator account is required.', 403),
            'not-found' => $this->error('INVITATION_NOT_FOUND', 'The invitation was not found.', 404),
            'email-already-registered', 'email-invited-elsewhere' => $this->error('EMAIL_IN_USE', 'That email address is already registered or invited elsewhere.', 409),
            default => $this->error('INVALID_REQUEST', 'The invitation details are invalid.', 422),
        };
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data, int $status = 200): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status)->header('Cache-Control', 'private, no-store');
    }

    /** @param array<string,mixed>|null $details */
    private function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => false, 'details' => $details])], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
