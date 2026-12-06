<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\ProjectActivityLog;
use App\Modules\Projects\Services\RecordProjectExport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Records that the caller downloaded or printed a project list, so it appears in the project activity log. */
final class RecordProjectExportController extends Controller
{
    public function __invoke(Request $request, string $projectId, RecordProjectExport $exports): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $input = $request->json()->all();
        $list = $input['list'] ?? null;
        $rowCount = $input['rowCount'] ?? null;
        $phase = $input['phase'] ?? null;
        $contractId = $input['contractId'] ?? null;
        $tenderId = $input['tenderId'] ?? null;
        $forContract = is_string($list) && in_array($list, RecordProjectExport::CONTRACT_LISTS, true);
        $forTender = is_string($list) && in_array($list, RecordProjectExport::TENDER_LISTS, true);
        if (! $request->isJson()
            || array_diff(array_keys($input), ['list', 'rowCount', 'phase', 'contractId', 'tenderId']) !== []
            || ! is_string($list) || ! array_key_exists($list, RecordProjectExport::LISTS)
            || ! is_int($rowCount) || $rowCount < 0 || $rowCount > RecordProjectExport::MAX_ROWS
            || ($phase !== null && ($list !== 'activity-log' || ! is_string($phase) || ! in_array($phase, ProjectActivityLog::PHASES, true)))
            || ($forContract ? ! is_string($contractId) || ! Str::isUuid($contractId) : $contractId !== null)
            || ($forTender ? ! is_string($tenderId) || ! Str::isUuid($tenderId) : $tenderId !== null)) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED', 'message' => 'The export record is invalid.', 'retryable' => false]], 422);
        }

        $result = $exports->record($user, strtolower($projectId), $list, $forContract ? strtolower((string) $contractId) : null, $forTender ? strtolower((string) $tenderId) : null, $rowCount, $phase === null ? [] : ['phase' => $phase]);
        if ($result['status'] !== 'recorded') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'This list is unavailable.', 'retryable' => false]], 404);
        }

        return response()->json([
            'data' => ['exportId' => $result['exportId'], 'recordedAt' => $result['recordedAt']],
            'meta' => ['correlationId' => (string) Str::uuid()],
        ], 201);
    }
}
