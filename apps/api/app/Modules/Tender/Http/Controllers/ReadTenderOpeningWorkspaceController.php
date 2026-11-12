<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderOpeningWorkspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadTenderOpeningWorkspaceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderOpeningWorkspace $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->execute($user, $tenderId);

        return match ($result['status']) {
            'ready' => $this->privateResponse(response()->json(['data' => $result['data']])),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function privateResponse(JsonResponse $response): JsonResponse
    {
        return $response->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, int $status): JsonResponse
    {
        return $this->privateResponse(response()->json(['error' => ['code' => $code, 'retryable' => false]], $status));
    }
}
