<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\CompleteSiteMeetingAction;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class CompleteSiteMeetingActionController extends Controller
{
    public function __invoke(Request $request, string $meetingMinutesId, string $actionId, CompleteSiteMeetingAction $complete): JsonResponse
    {
        $user = $request->user();
        $input = $request->all();
        $expectedKeys = ['commandType', 'commandId', 'meetingMinutesRef', 'actionRef', 'completionEvidenceFileVersionIds'];
        $providedKeys = array_keys($input);
        sort($expectedKeys);
        sort($providedKeys);
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || $providedKeys !== $expectedKeys || ! is_string($commandId) || $commandId !== ($input['commandId'] ?? null)
            || ($input['meetingMinutesRef']['recordId'] ?? null) !== $meetingMinutesId || ($input['actionRef']['recordId'] ?? null) !== $actionId) {
            return $this->error('VALIDATION_FAILED', 'The action-completion command or Idempotency-Key is invalid.', 400);
        }
        $validator = Validator::make($input, [
            'commandType' => ['required', 'in:site.meeting.action.complete'], 'commandId' => ['required', 'uuid'],
            'meetingMinutesRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'meetingMinutesRef.recordType' => ['required', 'in:site-meeting-minutes'], 'meetingMinutesRef.recordId' => ['required', 'uuid'],
            'meetingMinutesRef.businessVersion' => ['required', 'integer', 'min:1'],
            'actionRef' => ['required', 'array:recordType,recordId,businessVersion'], 'actionRef.recordType' => ['required', 'in:site-meeting-action'],
            'actionRef.recordId' => ['required', 'uuid'], 'actionRef.businessVersion' => ['required', 'integer', 'min:1'],
            'completionEvidenceFileVersionIds' => ['required', 'array', 'min:1'],
            'completionEvidenceFileVersionIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The action-completion command is invalid.', 400);
        }
        $result = $complete->execute($user, [
            'command_id' => $commandId, 'minutes_id' => $meetingMinutesId,
            'minutes_business_version' => (int) $input['meetingMinutesRef']['businessVersion'],
            'action_id' => $actionId, 'action_business_version' => (int) $input['actionRef']['businessVersion'],
            'evidence_file_version_ids' => array_values($input['completionEvidenceFileVersionIds']),
        ]);

        return match ($result['status']) {
            'completed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'Only the assigned action owner with current Contract access may complete this action.', 403),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for a different command.', 409),
            'already-completed' => $this->error('ACTION_ALREADY_COMPLETED', 'This action has already been completed.', 409),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The exact evidence or current source changed.', 409),
            default => $this->notFound(),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }

    private function notFound(): JsonResponse
    {
        return $this->error('MEETING_MINUTES_NOT_FOUND', 'Meeting minutes or action not found.', 404);
    }
}
