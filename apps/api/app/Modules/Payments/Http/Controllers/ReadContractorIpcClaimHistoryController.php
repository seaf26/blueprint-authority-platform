<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ReadContractorIpcClaimHistory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadContractorIpcClaimHistoryController extends Controller
{
    public function __invoke(Request $request, string $contractId, ReadContractorIpcClaimHistory $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        $rawPage = $request->query('page', '1');
        if (! is_string($rawPage) || ! preg_match('/^[1-9]\d{0,6}$/', $rawPage) || (int) $rawPage > 1_000_000) {
            return response()->json(['error' => ['code' => 'INVALID_PAGE', 'message' => 'The requested page is invalid.', 'retryable' => false]], 400);
        }

        $result = $read->execute($user, $contractId, (int) $rawPage);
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
