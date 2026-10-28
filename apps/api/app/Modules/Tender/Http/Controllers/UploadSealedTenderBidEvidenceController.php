<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\UploadSealedTenderBidEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;

final class UploadSealedTenderBidEvidenceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, UploadSealedTenderBidEvidence $service): JsonResponse
    {
        $providedKeys = array_merge(array_keys($request->input()), array_keys($request->allFiles()));
        if (array_diff($providedKeys, ['envelope', 'file']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only declared bid evidence fields are accepted.', 422);
        }
        $input = $request->validate(['envelope' => ['required', 'in:technical,financial'], 'file' => ['required', 'file']]);
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key is required.', 422);
        }
        $file = $request->file('file');
        if (! $file instanceof UploadedFile) {
            return $this->error('INVALID_REQUEST', 'A bid document file is required.', 422);
        }
        $outcome = $service->execute($user, $tenderId, $commandId, $input['envelope'], $file);

        return match ($outcome['status']) {
            'created' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key was used with different upload content.', 409),
            'envelope-already-uploaded' => $this->error('BID_ENVELOPE_ALREADY_UPLOADED', 'This envelope already has an immutable file version.', 409),
            'already-submitted' => $this->error('BID_ALREADY_SUBMITTED', 'The sealed bid can no longer be changed.', 409),
            'window-closed' => $this->error('TENDER_WINDOW_CLOSED', 'Bid evidence must be uploaded before the bid deadline.', 422),
            'financial-key-unavailable' => $this->error('FINANCIAL_ENVELOPE_KEY_UNAVAILABLE', 'Financial bid intake is unavailable.', 503),
            'denied' => $this->error('FORBIDDEN', 'Current qualified Estimator bid-submission authority is required.', 403),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 'Tender or bidder registration not found.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'Bid evidence could not be recorded.', 503),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
