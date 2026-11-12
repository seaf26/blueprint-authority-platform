<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\SubmitDesignDrawingRevision;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class SubmitDesignDrawingController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $drawingId, SubmitDesignDrawingRevision $submit): JsonResponse
    {
        $body = $request->all();
        $unknown = array_diff(array_keys($body), [
            'commandId', 'commandType', 'target', 'expectedConcurrencyVersion', 'fileVersionIds', 'revisionId',
        ]);
        $validator = Validator::make($body, [
            'commandId' => ['required', 'uuid'],
            'commandType' => ['required', 'in:design.drawing.submit'],
            'target' => ['required', 'array'],
            'target.recordType' => ['required', 'in:design.drawing-revision'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'expectedConcurrencyVersion' => ['required', 'integer', 'min:1', 'max:2147483647'],
            'fileVersionIds' => ['present', 'array', 'size:0'],
            'revisionId' => ['required', 'uuid'],
        ]);
        if ($unknown !== [] || $validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The exact drawing submission target is required.', 422);
        }
        $input = $validator->validated();
        $targetKeys = array_keys($input['target']);
        sort($targetKeys);
        if ($targetKeys !== ['businessVersion', 'recordId', 'recordType']
            || $input['target']['recordId'] !== $input['revisionId']) {
            return $this->error('INVALID_REQUEST', 'The exact drawing submission target is invalid.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $submit->execute($user, $projectId, $drawingId, [
            'command_id' => $input['commandId'],
            'command_type' => $input['commandType'],
            'target_record_type' => $input['target']['recordType'],
            'target_record_id' => $input['target']['recordId'],
            'target_business_version' => (int) $input['target']['businessVersion'],
            'expected_concurrency_version' => (int) $input['expectedConcurrencyVersion'],
            'file_version_ids' => $input['fileVersionIds'],
            'revision_id' => $input['revisionId'],
        ]);

        return match ($outcome['status']) {
            'submitted' => $this->record($outcome['record'] ?? null, 201),
            'replayed' => $this->record($outcome['record'] ?? null, 200),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was reused with different input.', 409),
            'stale' => $this->error('VERSION_CONFLICT', 'The drawing revision changed; reload the current version.', 409),
            'already-submitted' => $this->error('DESIGN_REVISION_ALREADY_SUBMITTED', 'This exact revision was already submitted.', 409),
            'already-decided' => $this->error('DESIGN_REVISION_NOT_DRAFT', 'This revision is no longer a draft.', 409),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'The Design discipline is frozen.', 409),
            'unassigned' => $this->error('DISCIPLINE_ASSIGNMENT_REQUIRED', 'An active assignment to this drawing discipline is required.', 403),
            'evidence-unavailable' => $this->error('EVIDENCE_VERSION_NOT_FOUND', 'The exact revision FileVersion is unavailable.', 404),
            'source-unavailable' => $this->error('SOURCE_UNAVAILABLE', 'The immutable submission history is unavailable.', 503),
            'concept-gate-unconfigured' => $this->error('CONCEPT_GATE_UNCONFIGURED', 'The Architectural concept gate has not been configured.', 422),
            'concept-approval-required' => $this->error('CONCEPT_APPROVAL_REQUIRED', 'The latest exact Architectural concept must be approved first.', 422),
            'denied' => $this->error('FORBIDDEN', 'Current Consultant submission authority is required.', 403),
            default => $this->error('REVISION_NOT_FOUND', 'The exact project drawing revision is unavailable.', 404),
        };
    }

    /** @param array<string,mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        if ($record === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The submission receipt is unavailable.', 503);
        }

        return response()->json([
            'data' => $record,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 409],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
