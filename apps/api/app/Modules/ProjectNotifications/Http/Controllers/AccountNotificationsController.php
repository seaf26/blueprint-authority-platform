<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\ProjectNotifications\Services\AccountNotifications;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Navbar bell: everything new for the signed-in person, across their projects. */
final class AccountNotificationsController extends Controller
{
    public function index(Request $request, AccountNotifications $notifications): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $notifications->feed($user) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['unreadCount' => $result['unreadCount'], 'items' => $result['items']]])
            ->header('Cache-Control', 'private, no-store');
    }

    public function readAll(Request $request, AccountNotifications $notifications): JsonResponse
    {
        if (! $request->isJson() || $request->json()->all() !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        $result = $user instanceof User ? $notifications->markAllRead($user) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['status' => 'read', 'changedCount' => $result['changedCount']]])
            ->header('Cache-Control', 'private, no-store');
    }

    public function read(Request $request, string $notificationId, AccountNotifications $notifications): JsonResponse
    {
        if (! $request->isJson() || $request->json()->all() !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $user = $request->user();
        $result = $user instanceof User ? $notifications->markRead($user, $notificationId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'NOTIFICATIONS_NOT_FOUND']], 404);
        }

        return response()->json(['data' => ['status' => 'read']])->header('Cache-Control', 'private, no-store');
    }
}
