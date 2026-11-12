<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class MarkProjectNotificationReadController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $notificationId, ProjectNotifications $notifications): JsonResponse
    {
        if (! $request->isJson() || $request->json()->all() !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        $result = $user instanceof User
            ? $notifications->markRead($user, $projectId, $notificationId)
            : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'PROJECT_NOTIFICATION_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['status' => 'read']])->header('Cache-Control', 'private, no-store');
    }
}
