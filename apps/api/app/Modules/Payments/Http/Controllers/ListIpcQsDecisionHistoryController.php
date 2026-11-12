<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ListIpcQsDecisionHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListIpcQsDecisionHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, ListIpcQsDecisionHistory $list): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $rawPage = $request->query('page', '1');
        if (! is_string($rawPage) || ! preg_match('/^[1-9][0-9]{0,6}$/', $rawPage)) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED', 'message' => 'The page parameter is invalid.', 'retryable' => false]], 400);
        }
        $page = (int) $rawPage;
        if ($page > ListIpcQsDecisionHistory::MAX_PAGE) {
            return response()->json(['error' => ['code' => 'VALIDATION_FAILED', 'message' => 'The page parameter is invalid.', 'retryable' => false]], 400);
        }

        $result = $list->execute($user, $contractId, $page);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => [
            'items' => $result['items'],
            'page' => $result['page'],
            'pageSize' => $result['pageSize'],
            'hasNext' => $result['hasNext'],
            'hasPrevious' => $result['hasPrevious'],
        ]])
            ->header('Cache-Control', 'private, no-store');
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'CONTRACT_NOT_FOUND', 'message' => 'Contract not found.', 'retryable' => false]], 404);
    }
}
