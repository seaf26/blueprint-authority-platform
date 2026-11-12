<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderEvaluationConfigurationWorkspace;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadTenderEvaluationConfigurationWorkspaceController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ReadTenderEvaluationConfigurationWorkspace $workspace): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->response('UNAUTHENTICATED', 401);
        }
        $result = $workspace->execute($user, $tenderId);
        if ($result['status'] === 'ready') {
            return response()->json(['data' => $result['data']])->header('Cache-Control', 'private, no-store');
        }

        return $this->response($result['status'] === 'inaccessible' ? 'TENDER_NOT_FOUND' : 'FORBIDDEN', $result['status'] === 'inaccessible' ? 404 : 403);
    }

    private function response(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => false]], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
