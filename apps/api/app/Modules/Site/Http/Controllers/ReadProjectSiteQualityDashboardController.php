<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadProjectSiteQualityDashboard;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadProjectSiteQualityDashboardController extends Controller
{
    public function __invoke(Request $request, string $projectId, ReadProjectSiteQualityDashboard $dashboard): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $result = $dashboard->read(
            $user,
            $projectId,
            (string) $request->query('from', ''),
            (string) $request->query('to', ''),
        );
        if ($result['status'] === 'invalid-period') {
            return response()->json(['error' => ['code' => 'INVALID_REPORT_PERIOD', 'message' => 'Choose a valid reporting period of no more than 367 calendar dates.', 'retryable' => false]], 422, ['Cache-Control' => 'private, no-store']);
        }
        if ($result['status'] === 'source-unavailable') {
            return response()->json(['error' => ['code' => 'SITE_QUALITY_SOURCE_UNAVAILABLE', 'message' => 'A project quality setting cannot be evaluated safely.', 'retryable' => true]], 503, ['Cache-Control' => 'private, no-store']);
        }
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        // The severity map is a JSON object even when it is empty; PHP would otherwise send `[]`.
        $report = $result['report'];
        $report['openNcrsBySeverity'] = (object) $report['openNcrsBySeverity'];

        return response()->json([
            'data' => $report,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString()],
        ], 200, ['Cache-Control' => 'private, no-store']);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND', 'message' => 'Project not found.', 'retryable' => false]], 404, ['Cache-Control' => 'private, no-store']);
    }
}
