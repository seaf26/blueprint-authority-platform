<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReviewSiteTeamMemberChange;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReviewSiteTeamMemberChangeController extends Controller
{
    public function __invoke(Request $request, string $changeId, ReviewSiteTeamMemberChange $service): JsonResponse
    {
        $input = $request->all();
        $validator = Validator::make($input, ['team_version' => ['required', 'integer', 'min:1'], 'cv_version' => ['required', 'integer', 'min:1'], 'decision' => ['required', 'in:approved,rejected'], 'reason' => ['required', 'string', 'min:1', 'max:4000']]);
        if ($validator->fails() || array_diff(array_keys($input), ['team_version', 'cv_version', 'decision', 'reason']) !== []) {
            return $this->error('VALIDATION_FAILED', 'The Consultant review is invalid.', 422);
        }
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key is required.', 422);
        }
        $result = $service->execute($user, $changeId, $commandId, $validator->validated());

        return match ($result['status']) {
            'recorded' => response()->json(['data' => $result['result']], 200), 'replayed' => response()->json(['data' => $result['result']]), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different input.', 409), 'stale' => $this->error('VERSION_CONFLICT', 'The proposed person or CV version is no longer pending review.', 409), 'inaccessible' => $this->error('CHANGE_NOT_FOUND', 'The team change is inaccessible.', 404), default => $this->error('SOURCE_UNAVAILABLE', 'The Consultant decision could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
