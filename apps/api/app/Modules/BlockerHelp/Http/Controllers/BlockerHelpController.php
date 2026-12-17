<?php

namespace App\Modules\BlockerHelp\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\BlockerHelp\Services\BlockerHelp;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Owner decision 2026-12-17: who can clear a blocker, a link if it is you, else they are told (once a day). */
final class BlockerHelpController extends Controller
{
    public function __invoke(Request $request, string $projectId, BlockerHelp $help): JsonResponse
    {
        $items = $request->json('items');
        $notify = $request->json('notify');
        $locale = $request->json('locale', 'en');
        $urgent = $request->json('urgent', false);
        if (! $request->isJson() || ! is_array($items) || ! array_is_list($items) || ! is_bool($notify) || ! is_bool($urgent)
            || ! in_array($locale, ['en', 'ar'], true)) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $clean = [];
        foreach ($items as $item) {
            if (! is_array($item) || ! is_string($item['kind'] ?? null) || strlen($item['kind']) > 64
                || (isset($item['subjectId']) && ! is_string($item['subjectId']))) {
                return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
            }
            $clean[] = ['kind' => $item['kind'], 'subjectId' => $item['subjectId'] ?? null];
        }
        $user = $request->user();
        $result = $user instanceof User ? $help->resolve($user, $projectId, $clean, $notify, $locale, $urgent) : ['status' => 'inaccessible'];
        if ($result['status'] === 'invalid') {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['items' => $result['items']]])->header('Cache-Control', 'private, no-store');
    }
}
