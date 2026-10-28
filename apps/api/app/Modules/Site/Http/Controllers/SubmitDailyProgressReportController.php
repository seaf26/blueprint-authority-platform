<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SubmitDailyProgressReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SubmitDailyProgressReportController extends Controller
{
    /** @var list<string> */
    private const KEYS = ['reportId', 'contractId', 'reportDate', 'weather', 'labourCount', 'equipment', 'completedActivities', 'ongoingActivities', 'issues', 'delays', 'photoFileVersionIds', 'issue'];

    public function __invoke(Request $request, SubmitDailyProgressReport $submit): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current contractor authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        $expected = self::KEYS;
        sort($provided);
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'reportId' => ['required', 'uuid'], 'contractId' => ['required', 'uuid'], 'reportDate' => ['required', 'date_format:Y-m-d'],
            'weather' => ['nullable', 'string'], 'labourCount' => ['nullable', 'integer'], 'equipment' => ['array'], 'equipment.*' => ['string'],
            'completedActivities' => ['array'], 'completedActivities.*' => ['string'], 'ongoingActivities' => ['array'], 'ongoingActivities.*' => ['string'],
            'issues' => ['array'], 'issues.*' => ['string'], 'delays' => ['array'], 'delays.*' => ['string'],
            'photoFileVersionIds' => ['array'], 'photoFileVersionIds.*' => ['uuid', 'distinct'], 'issue' => ['boolean'],
        ]);
        $commandId = $request->header('Idempotency-Key');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128) {
            return $this->error('VALIDATION_FAILED', 'The request body or Idempotency-Key is invalid.', 400);
        }
        $result = $submit->execute($user, [
            'command_id' => $commandId, 'report_id' => $input['reportId'], 'contract_id' => $input['contractId'], 'report_date' => $input['reportDate'],
            'weather' => $input['weather'] ?? '', 'labour_count' => $input['labourCount'], 'equipment' => array_values($input['equipment']),
            'completed_activities' => array_values($input['completedActivities']), 'ongoing_activities' => array_values($input['ongoingActivities']),
            'issues' => array_values($input['issues']), 'delays' => array_values($input['delays']), 'photo_file_version_ids' => array_values($input['photoFileVersionIds']), 'issue' => $input['issue'],
        ]);

        return match ($result['status']) {
            'issued', 'drafted' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'incomplete' => response()->json(['error' => ['code' => 'DAILY_REPORT_INCOMPLETE', 'message' => 'The daily report is incomplete.', 'missing' => $result['missing'], 'retryable' => false]], 422),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The daily report source, evidence, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract is not available for Site daily reporting.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
