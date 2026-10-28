<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\IssueSiteMeetingMinutes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class IssueSiteMeetingMinutesController extends Controller
{
    public function __invoke(Request $request, IssueSiteMeetingMinutes $issue): JsonResponse
    {
        $user = $request->user();
        $input = $request->all();
        $keys = ['commandType', 'commandId', 'meetingMinutesRef', 'contractId', 'meetingType', 'meetingDate', 'attendeeAccountIds', 'agenda', 'decisions', 'actions', 'issuedFileVersionIds', 'requiredSignatureAccountIds'];
        $provided = array_keys($input);
        sort($provided);
        sort($keys);
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User || $provided !== $keys || ! is_string($commandId) || $commandId !== ($input['commandId'] ?? null)) {
            return $this->error('VALIDATION_FAILED', 'The meeting-minutes command or Idempotency-Key is invalid.', 400);
        }

        $validator = Validator::make($input, [
            'commandType' => ['required', 'in:site.meeting.issue'], 'commandId' => ['required', 'uuid'],
            'meetingMinutesRef' => ['required', 'array:recordType,recordId,businessVersion'],
            'meetingMinutesRef.recordType' => ['required', 'in:site-meeting-minutes'], 'meetingMinutesRef.recordId' => ['required', 'uuid'],
            'meetingMinutesRef.businessVersion' => ['required', 'integer', 'in:1'], 'contractId' => ['required', 'uuid'],
            'meetingType' => ['required', 'string', 'min:1', 'max:100'], 'meetingDate' => ['required', 'date_format:Y-m-d'],
            'attendeeAccountIds' => ['required', 'array', 'min:1'], 'attendeeAccountIds.*' => ['required', 'uuid', 'distinct'],
            'agenda' => ['required', 'string', 'min:1'], 'decisions' => ['present', 'array'], 'decisions.*' => ['required', 'string', 'min:1'],
            'actions' => ['present', 'array'], 'actions.*' => ['required', 'array:ref,title,ownerAccountId,dueDate'],
            'actions.*.ref' => ['required', 'array:recordType,recordId,businessVersion'], 'actions.*.ref.recordType' => ['required', 'in:site-meeting-action'],
            'actions.*.ref.recordId' => ['required', 'uuid', 'distinct'], 'actions.*.ref.businessVersion' => ['required', 'integer', 'in:1'],
            'actions.*.title' => ['required', 'string', 'min:1'], 'actions.*.ownerAccountId' => ['required', 'uuid'],
            'actions.*.dueDate' => ['required', 'date_format:Y-m-d'], 'issuedFileVersionIds' => ['present', 'array'],
            'issuedFileVersionIds.*' => ['required', 'uuid', 'distinct'], 'requiredSignatureAccountIds' => ['present', 'array'],
            'requiredSignatureAccountIds.*' => ['required', 'uuid', 'distinct'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The meeting-minutes command is invalid.', 400);
        }

        $result = $issue->execute($user, [
            'command_id' => $commandId, 'minutes_id' => $input['meetingMinutesRef']['recordId'],
            'business_version' => (int) $input['meetingMinutesRef']['businessVersion'], 'contract_id' => $input['contractId'],
            'meeting_type' => $input['meetingType'], 'meeting_date' => $input['meetingDate'],
            'attendee_account_ids' => array_values($input['attendeeAccountIds']), 'agenda' => $input['agenda'],
            'decisions' => array_values($input['decisions']),
            'actions' => array_map(static fn (array $action): array => [
                'id' => $action['ref']['recordId'], 'title' => $action['title'],
                'owner_account_id' => $action['ownerAccountId'], 'due_date' => $action['dueDate'],
            ], $input['actions']),
            'issued_file_version_ids' => array_values($input['issuedFileVersionIds']),
            'required_signature_account_ids' => array_values($input['requiredSignatureAccountIds']),
        ]);

        return match ($result['status']) {
            'issued' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current Contract-scoped Resident Engineer grant is required.', 403),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for a different meeting-minutes command.', 409),
            'source-changed' => $this->error('VERSION_CONFLICT', 'The selected minutes, assigned accounts, or exact evidence source changed.', 409),
            default => $this->error('SITE_UNAVAILABLE', 'The active Contract and current three-party handover are required.', 409),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
