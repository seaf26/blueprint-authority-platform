<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderAddendumService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class AcknowledgeTenderAddendumController extends Controller
{
    public function __invoke(Request $request, string $tenderId, int $addendumNumber, TenderAddendumService $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['expected_concurrency_version', 'business_version', 'addendum_version']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only declared acknowledgement fields are accepted.', 422);
        }
        $input = $request->validate([
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'business_version' => ['required', 'integer', 'min:1'],
            'addendum_version' => ['required', 'integer', 'min:1'],
        ]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key header is required.', 422);
        }
        $outcome = $service->acknowledge($user, $tenderId, $addendumNumber, $input + ['command_id' => $commandId]);

        return match ($outcome['status']) {
            'acknowledged' => response()->json(['data' => $outcome['record']], 202),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command conflicts with its stored acknowledgement receipt or source history.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The Tender or addendum version has changed; refresh before acknowledging.', 409),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 'Acknowledgements can only be made before the bid deadline.', 422),
            'already-acknowledged' => $this->error('ALREADY_ACKNOWLEDGED', 'This company already acknowledged this addendum.', 409),
            'denied' => $this->error('FORBIDDEN', 'Current qualified Estimator acknowledgement authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender addendum not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The acknowledgement could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
