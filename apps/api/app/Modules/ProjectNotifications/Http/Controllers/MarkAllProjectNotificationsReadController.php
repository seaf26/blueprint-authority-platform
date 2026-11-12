<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class MarkAllProjectNotificationsReadController extends Controller
{
    public function __invoke(Request $request, string $projectId, ProjectNotifications $notifications): JsonResponse
    {
        if (! $request->isJson() || $request->json()->all() !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        $result = $user instanceof User
            ? $notifications->markAllRead($user, $projectId)
            : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'PROJECT_NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['status' => 'read', 'changedCount' => $result['changedCount']]])
            ->header('Cache-Control', 'private, no-store');
    }
}
