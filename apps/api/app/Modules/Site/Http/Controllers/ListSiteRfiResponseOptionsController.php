<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteRfiResponseOptions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListSiteRfiResponseOptionsController extends Controller
{
    public function __invoke(Request $request, string $contractId, SiteRfiResponseOptions $options): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error(401);
        }

        $result = $options->list($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error(404);
        }

        return response()->json(['data' => ['items' => $result['items']]]);
    }

    private function error(int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $status === 401 ? 'UNAUTHENTICATED' : 'RFI_RESPONSE_QUEUE_NOT_FOUND', 'message' => 'The Site RFI response queue is unavailable.', 'retryable' => false]], $status);
    }
}
