<?php

namespace App\Modules\ProjectNotifications\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Foundation\Http\Middleware\UtcApiTimestamps;
use App\Support\RequestLookupMemo;
use App\Modules\ProjectNotifications\Contracts\ProjectNotificationLister;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Streams only currently resolvable project notices; browsers reconnect after each bounded stream. */
final class StreamProjectNotificationsController extends Controller
{
    public function __invoke(Request $request, string $projectId, ProjectNotificationLister $notifications): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $notifications->list($user, $projectId)['status'] !== 'ready') {
            return response()->json(['error' => ['code' => 'PROJECT_NOTIFICATIONS_NOT_FOUND']], 404)
                ->header('Cache-Control', 'private, no-store');
        }

        return response()->stream(function () use ($user, $projectId, $notifications): void {
            $last = null;
            for ($tick = 0; $tick < 25; $tick++) {
                // This request stays open; forget remembered lookups so access removed meanwhile is seen.
                app(RequestLookupMemo::class)->forgetAll();
                $result = $notifications->list($user, $projectId);
                if ($result['status'] !== 'ready') {
                    echo "event: access-revoked\ndata: {}\n\n";
                    @ob_flush();
                    flush();

                    return;
                }
                // A stream is not a JSON response, so the UTC marking middleware does not reach it; mark times here.
                $payload = UtcApiTimestamps::mark(['projectId' => $projectId, 'items' => $result['items']]);
                $fingerprint = hash('sha256', json_encode($payload, JSON_THROW_ON_ERROR));
                if ($fingerprint !== $last) {
                    echo 'event: inbox'."\n".'data: '.json_encode($payload, JSON_THROW_ON_ERROR)."\n\n";
                    $last = $fingerprint;
                } else {
                    echo ": keep-alive\n\n";
                }
                @ob_flush();
                flush();
                if (connection_aborted()) {
                    return;
                }
                sleep(1);
            }
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'private, no-store, no-transform',
            'Connection' => 'keep-alive',
            'X-Accel-Buffering' => 'no',
        ]);
    }
}
