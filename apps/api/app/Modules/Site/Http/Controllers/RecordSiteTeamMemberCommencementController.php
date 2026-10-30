<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\RecordSiteTeamMemberCommencement;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class RecordSiteTeamMemberCommencementController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $memberId, RecordSiteTeamMemberCommencement $service): JsonResponse
    {
        $input = $request->all();
        $validator = Validator::make($input, ['member_id' => ['required', 'uuid', 'in:'.$memberId], 'team_version' => ['required', 'integer', 'min:1'], 'approval_id' => ['required', 'uuid'], 'approval_version' => ['required', 'integer', 'min:1']]);
        if ($validator->fails() || array_diff(array_keys($input), ['member_id', 'team_version', 'approval_id', 'approval_version']) !== []) {
            return $this->error('VALIDATION_FAILED', 'The commencement command is invalid.', 422);
        }
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key is required.', 422);
        }
        $result = $service->execute($user, $contractId, $memberId, $commandId, $validator->validated());

        return match ($result['status']) {
            'commenced' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']]), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409), 'approval-required' => $this->error('SITE_TEAM_APPROVAL_REQUIRED', 'The exact person and team version require current Consultant approval before commencement.', 422), 'inaccessible' => $this->error('CONTRACT_NOT_FOUND', 'The Contract or current Contractor authority was not found.', 404), default => $this->error('SOURCE_UNAVAILABLE', 'Commencement could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
