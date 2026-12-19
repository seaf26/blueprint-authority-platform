<?php

namespace App\Modules\Tender\BoqSheet;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The tender summary a contractor reads before registering interest, on "Browse tenders". */
final class TenderSummaryController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderSummary $summary): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User && $request->query() === [] ? $summary->read($user, $tenderId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ok') {
            return response()->json(['error' => ['code' => 'NOT_FOUND', 'message' => 'Not found.', 'retryable' => false]], 404);
        }

        return response()->json(['data' => $result['summary']])
            ->header('Cache-Control', 'private, no-store');
    }
}
