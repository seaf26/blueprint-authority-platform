<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignProjectDrawingPrefixService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadDesignProjectDrawingPrefixController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignProjectDrawingPrefixService $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $record = $service->read($user, $projectId);
        if ($record === null) {
            return $this->error('PROJECT_NOT_FOUND', 'Project not found.', 404);
        }

        return response()->json(['data' => $record, 'meta' => [
            'correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(),
            'source_version' => (int) ($record['settings_version'] ?? 1),
        ]], 200, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1]],
            $status, ['Cache-Control' => 'private, no-store, max-age=0', 'Pragma' => 'no-cache']);
    }
}
