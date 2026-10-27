<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadScopedDailyProgressReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReadScopedDailyProgressReportController extends Controller
{
    public function __invoke(Request $request, string $dailyReportId, ReadScopedDailyProgressReport $read): JsonResponse
    {
        $user = $request->user();
        $validator = Validator::make($request->query(), ['projectId' => ['required', 'uuid'], 'contractId' => ['required', 'uuid']]);
        if (! $user instanceof User || $validator->fails()) {
            return $this->notFound();
        }
        $input = $validator->validated();
        $result = $read->read($user, $input['projectId'], $input['contractId'], $dailyReportId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => $result['data'], 'meta' => ['projection_version' => 1, 'data_as_of' => now()->toISOString()]]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'DAILY_REPORT_NOT_FOUND', 'message' => 'Daily report not found.', 'retryable' => false]], 404);
    }
}
