<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\RecordDesignExport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Records that the caller downloaded or printed a design list, so it appears in the project activity log. */
final class RecordDesignExportController extends Controller
{
    public function __invoke(Request $request, string $projectId, RecordDesignExport $exports): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED', 'message' => 'Authentication is required.', 'retryable' => false]], 401);
        }
        $input = $request->json()->all();
        $list = $input['list'] ?? null;
        $format = $input['format'] ?? null;
        $rowCount = $input['rowCount'] ?? null;
        if (! $request->isJson()
            || array_diff(array_keys($input), ['list', 'format', 'rowCount']) !== []
            || ! is_string($list) || ! in_array($list, RecordDesignExport::LISTS, true)
            || ! is_string($format) || ! in_array($format, RecordDesignExport::FORMATS, true)
            || ($format === 'print' && ! in_array($list, RecordDesignExport::PRINTABLE, true))
            || ! is_int($rowCount) || $rowCount < 0 || $rowCount > RecordDesignExport::MAX_ROWS) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED', 'message' => 'The export record is invalid.', 'retryable' => false]], 422);
        }

        $result = $exports->record($user, strtolower($projectId), $list, $format, $rowCount);
        if ($result['status'] !== 'recorded') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'This list is unavailable.', 'retryable' => false]], 404);
        }

        return response()->json([
            'data' => ['exportId' => $result['exportId'], 'recordedAt' => $result['recordedAt']],
            'meta' => ['correlationId' => (string) Str::uuid()],
        ], 201);
    }
}
