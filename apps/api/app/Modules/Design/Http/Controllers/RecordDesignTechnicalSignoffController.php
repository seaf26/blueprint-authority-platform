<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignDecisionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class RecordDesignTechnicalSignoffController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, DesignDecisionService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_keys($request->all()), [
            'commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds', 'revisionId',
        ]);
        $input = $request->validate([
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.signoff.record'],
            'target.recordType' => ['required', 'in:design.drawing-revision'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
            'revisionId' => ['required', 'uuid'],
        ]);
        $targetKeys = array_keys($input['target'] ?? []);
        sort($targetKeys);
        if ($unknownKeys !== [] || $targetKeys !== ['businessVersion', 'recordId', 'recordType']
            || $input['target']['recordId'] !== $input['revisionId']) {
            return $this->error('INVALID_REQUEST', 'The sign-off target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->recordTechnicalSignoff($user, $projectId, $drawingId, [
            'command_id' => $input['commandId'],
            'revision_id' => $input['revisionId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_record_version' => (int) $input['expectedConcurrencyVersion'],
        ]);

        return match ($outcome['status']) {
            'signed-off' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The revision changed after it was read.', 409),
            'submission-required' => $this->error('DESIGN_REVISION_NOT_SUBMITTED', 'The exact drawing revision must be submitted before technical sign-off.', 409),
            'major-comments-open' => $this->error('MAJOR_COMMENTS_NOT_CLOSED', 'All Major comments on the drawing must be Closed.', 422),
            'already-decided' => $this->error('REVISION_ALREADY_DECIDED', 'This revision already has a sign-off decision.', 409),
            'unassigned', 'denied' => $this->error('FORBIDDEN', 'Current assigned Owner Technical Reviewer authority is required.', 403),
            'inaccessible' => $this->error('NOT_FOUND', 'The exact submitted revision is unavailable.', 404),
            default => $this->error('SOURCE_UNAVAILABLE', 'The technical sign-off could not be completed.', 503),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null
            ? $this->error('SOURCE_UNAVAILABLE', 'The sign-off result is unavailable.', 503)
            : response()->json(['data' => $record], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409]], $status);
    }
}
