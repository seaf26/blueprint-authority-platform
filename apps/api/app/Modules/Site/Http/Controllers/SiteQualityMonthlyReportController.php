<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteQualityMonthlyReport;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Monthly quality report of a contract (spec 342): GET ?month=YYYY-MM, for everyone who reads the site forms. */
final class SiteQualityMonthlyReportController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteQualityMonthlyReport $reports): JsonResponse
    {
        $user = $request->user();
        $query = $request->query();
        if (! $user instanceof User || array_keys($query) !== ['month'] || ! is_string($query['month'])) {
            return $this->error('VALIDATION_FAILED', 'Send month as YYYY-MM.', 422);
        }
        $result = $reports->forUser($user, $contractId, $query['month']);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'invalid' => $this->error('VALIDATION_FAILED', 'Send month as YYYY-MM.', 422),
            default => $this->error('NOT_FOUND', 'The report is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
