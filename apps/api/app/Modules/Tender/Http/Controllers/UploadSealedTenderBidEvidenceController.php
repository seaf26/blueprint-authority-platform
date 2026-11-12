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
        if (array_diff($providedKeys, ['envelope', 'file', 'member_id', 'name', 'role', 'bid_id']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only declared bid evidence fields are accepted.', 422);
        }
        $input = $request->validate(['envelope' => ['required', 'in:technical,financial,team_cv,revision_technical,revision_financial'], 'file' => ['required', 'file'], 'member_id' => ['required_if:envelope,team_cv', 'nullable', 'uuid'], 'name' => ['required_if:envelope,team_cv', 'nullable', 'string', 'min:1', 'max:240'], 'role' => ['required_if:envelope,team_cv', 'nullable', 'string', 'min:1', 'max:120'], 'bid_id' => ['required_if:envelope,revision_technical,revision_financial', 'nullable', 'uuid']]);
        if ($input['envelope'] !== 'team_cv' && array_intersect($providedKeys, ['member_id', 'name', 'role']) !== []) {
            return $this->error('INVALID_REQUEST', 'Team-member fields are accepted only for a team CV upload.', 422);
        }
        if (! in_array($input['envelope'], ['revision_technical', 'revision_financial'], true) && in_array('bid_id', $providedKeys, true)) {
            return $this->error('INVALID_REQUEST', 'A bid ID is accepted only for bid revision evidence.', 422);
        }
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
        $outcome = $service->execute($user, $tenderId, $commandId, $input['envelope'], $file, $input['envelope'] === 'team_cv' ? ['member_id' => $input['member_id'], 'name' => $input['name'], 'role' => $input['role']] : (in_array($input['envelope'], ['revision_technical', 'revision_financial'], true) ? ['bid_id' => $input['bid_id']] : null));

        return match ($outcome['status']) {
            'created' => response()->json(['data' => $outcome['record']], 201),
            'replayed' => response()->json(['data' => $outcome['record']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The idempotency key was used with different upload content.', 409),
            'envelope-already-uploaded' => $this->error('BID_ENVELOPE_ALREADY_UPLOADED', 'This envelope already has an immutable file version.', 409),
            'stale-bid' => $this->error('BID_REVISION_SOURCE_STALE', 'The current bid changed or outstanding addenda must be acknowledged before revision evidence is uploaded.', 409),
            'member-cv-exists' => $this->error('BID_TEAM_MEMBER_ALREADY_UPLOADED', 'This named bid-team member already has an immutable CV version.', 409),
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
