<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ProjectNotifications\Services\ProjectNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class OpenProjectNotificationController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $notificationId, ProjectNotifications $notifications): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $notifications->open($user, $projectId, $notificationId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'PROJECT_NOTIFICATION_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['projectId' => $projectId, 'item' => $result['item']]])
            ->header('Cache-Control', 'private, no-store');
    }
}
