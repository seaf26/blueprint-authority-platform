<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadScopedSiteMeetingMinutes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadScopedSiteMeetingMinutesController extends Controller
{
    public function __invoke(Request $request, string $meetingMinutesId, ReadScopedSiteMeetingMinutes $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }
        $result = $read->read($user, $meetingMinutesId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['item' => $result['data']], 'meta' => [
            'correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toISOString(),
        ]]);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'MEETING_MINUTES_NOT_FOUND', 'message' => 'Meeting minutes not found.', 'retryable' => false]], 404);
    }
}
