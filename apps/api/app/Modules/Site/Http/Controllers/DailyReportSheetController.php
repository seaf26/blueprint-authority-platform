<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\DailyReportSheets;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Paper-form details of a daily report and its printable read (owner request 2026-12-08). */
final class DailyReportSheetController extends Controller
{
    public function show(Request $request, string $contractId, string $dailyReportId, DailyReportSheets $sheets): JsonResponse
    {
        $user = $request->user();
        $projectId = $request->query('projectId');
        if (! $user instanceof User || ! is_string($projectId) || ! Str::isUuid($projectId) || array_keys($request->query()) !== ['projectId']) {
            return $this->error('DAILY_REPORT_NOT_FOUND', 'Daily report not found.', 404);
        }
        $result = $sheets->read($user, $projectId, $contractId, $dailyReportId);
        if ($result['status'] !== 'ready') {
            return $this->error('DAILY_REPORT_NOT_FOUND', 'Daily report not found.', 404);
        }

        return response()->json(['data' => $result['data'], 'meta' => ['data_as_of' => now()->toISOString()]])
            ->header('Cache-Control', 'private, no-store');
    }

    public function update(Request $request, string $contractId, string $dailyReportId, DailyReportSheets $sheets): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'A current contractor account is required.', 403);
        }
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $version = $input['recordVersion'] ?? null;
        $sheet = $keys === ['recordVersion', 'sheet'] ? DailyReportSheets::normalize($input['sheet']) : null;
        if ($sheet === null || ! is_int($version) || $version < 0) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion and a complete sheet of known fields.', 422);
        }
        $result = $sheets->save($user, $contractId, $dailyReportId, $sheet, $version);

        return match ($result['status']) {
            'saved' => response()->json(['data' => $result['result']])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'The sheet changed. Reload and try again.', 409),
            'unknownItem' => $this->error('VALIDATION_FAILED', 'A line names a BOQ item that is not in this contract.', 422),
            'locked' => $this->error('DAILY_REPORT_ISSUED', 'An issued daily report cannot be changed; issue a correction instead.', 409),
            'denied' => $this->error('FORBIDDEN', 'A current contract-scoped Contractor Site Engineer grant is required.', 403),
            default => $this->error('NOT_FOUND', 'The daily report is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
