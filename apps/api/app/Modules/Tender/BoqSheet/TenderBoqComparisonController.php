<?php

namespace App\Modules\Tender\BoqSheet;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Bid totals and the line-by-line BOQ comparison after opening (spec 358 part 3). */
final class TenderBoqComparisonController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderBoqComparison $comparison): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $comparison->read($user, $tenderId) : ['status' => 'inaccessible'];

        return match ($result['status']) {
            'ok' => response()->json(['data' => $result['data'] ?? []])->header('Cache-Control', 'private, no-store'),
            'no-sheet' => $this->error('BOQ_SHEET_NOT_USED', 'This tender\'s BOQ was not built in the app.', 404),
            'not-opened' => $this->error('NOT_OPENED', 'The envelopes have not been opened yet.', 409),
            default => $this->error('NOT_FOUND', 'Not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
