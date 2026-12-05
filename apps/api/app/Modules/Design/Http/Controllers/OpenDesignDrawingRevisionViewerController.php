<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\RequestDesignRevisionViewer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class OpenDesignDrawingRevisionViewerController extends Controller
{
    public function __invoke(
        Request $request,
        string $projectId,
        string $drawingId,
        string $revisionId,
        RequestDesignRevisionViewer $viewer,
    ): JsonResponse {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $viewer->execute($user, $projectId, $drawingId, $revisionId, $request->query('retry') === '1');

        return match ($result['status']) {
            'not-found' => $this->error('DRAWING_REVISION_VIEWER_NOT_FOUND', 'Design revision viewer is unavailable.', 404),
            'unavailable' => $this->error('VIEWER_UNAVAILABLE', 'The drawing viewer is temporarily unavailable.', 503),
            default => $this->data($result),
        };
    }

    /** @param array{status: string, viewer?: array<string, mixed>} $result */
    private function data(array $result): JsonResponse
    {
        $data = ['status' => $result['status']];
        if (isset($result['viewer'])) {
            $data['viewer'] = $result['viewer'];
        }

        return response()->json(['data' => $data, 'meta' => $this->meta()], 200, [
            'Cache-Control' => 'private, no-store, max-age=0',
            'Pragma' => 'no-cache',
        ]);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => $status === 503],
            'meta' => $this->meta(),
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    /** @return array{correlation_id: string, data_as_of: string} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
    }
}
