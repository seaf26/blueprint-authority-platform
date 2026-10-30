<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteTeamMemberCv;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

final class UploadSiteTeamMemberCvController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $memberId, UploadSiteTeamMemberCv $service): JsonResponse
    {
        $input = $request->all();
        if (array_diff(array_keys($input), ['team_version', 'file']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only team version and CV file are accepted.', 422);
        }
        $validator = Validator::make($input, ['team_version' => ['required', 'integer', 'min:1'], 'file' => ['required', 'file']]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $file = $request->file('file');
        if ($validator->fails() || ! $file instanceof UploadedFile) {
            return $this->error('VALIDATION_FAILED', 'A valid team version and CV file are required.', 422);
        }
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key is required.', 422);
        }
        $result = $service->execute($user, $contractId, $memberId, (int) $validator->validated()['team_version'], $commandId, $file);

        return match ($result['status']) {
            'uploaded' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']]), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The idempotency key was used with different CV bytes.', 409), 'cv-version-exists' => $this->error('TEAM_CV_VERSION_EXISTS', 'This person already has a CV FileVersion for the requested team version.', 409), 'inaccessible' => $this->error('CONTRACT_NOT_FOUND', 'The Contract or current Contractor authority was not found.', 404), default => $this->error('SOURCE_UNAVAILABLE', 'The CV could not be stored.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
