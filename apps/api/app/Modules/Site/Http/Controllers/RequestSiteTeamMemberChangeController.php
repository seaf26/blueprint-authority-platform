<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RequestSiteTeamMemberChange;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RequestSiteTeamMemberChangeController extends Controller
{
    public function __invoke(Request $request, string $contractId, RequestSiteTeamMemberChange $service): JsonResponse
    {
        $input = $request->all();
        $validator = Validator::make($input, ['member_id' => ['required', 'uuid'], 'team_version' => ['required', 'integer', 'min:1'], 'name' => ['required', 'string', 'min:1', 'max:240'], 'role' => ['required', 'string', 'min:1', 'max:120'], 'cv_file_version_id' => ['required', 'uuid'], 'cv_version' => ['required', 'integer', 'min:1'], 'change_type' => ['required', 'in:addition,replacement'], 'replaces_member_id' => ['present', 'nullable', 'uuid'], 'reason' => ['required', 'string', 'min:1', 'max:4000']]);
        if ($validator->fails() || array_diff(array_keys($input), ['member_id', 'team_version', 'name', 'role', 'cv_file_version_id', 'cv_version', 'change_type', 'replaces_member_id', 'reason']) !== []) {
            return $this->error('VALIDATION_FAILED', 'The team change request is invalid.', 422);
        }
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key is required.', 422);
        }
        $result = $service->execute($user, $contractId, $commandId, $validator->validated());

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']]), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409), 'evidence-invalid' => $this->error('TEAM_CV_INVALID', 'The CV must be a current FileVersion scoped to this Contract and proposed team version.', 422), 'member-not-current' => $this->error('TEAM_MEMBER_NOT_CURRENT', 'A replacement must identify a current member of the accepted contract team.', 422), 'member-already-current' => $this->error('TEAM_MEMBER_ALREADY_CURRENT', 'An addition must use a member identifier not already on the accepted contract team.', 422), 'replacement-pending' => $this->error('TEAM_MEMBER_REPLACEMENT_PENDING', 'A replacement decision is already pending for this current team member.', 409), 'invalid' => $this->error('VALIDATION_FAILED', 'The requested addition or replacement references are inconsistent.', 422), 'inaccessible' => $this->error('CONTRACT_NOT_FOUND', 'The Contract or current Contractor authority was not found.', 404), default => $this->error('SOURCE_UNAVAILABLE', 'The team change could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
