<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignSiteNoteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class DesignSiteNoteController extends Controller
{
    public function index(Request $request, string $projectId, string $drawingId, string $revisionId, DesignSiteNoteService $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $service->list($user, $projectId, $drawingId, $revisionId);

        return $result === null
            ? $this->error('DESIGN_SITE_NOTES_NOT_FOUND', 'Design site notes are unavailable.', 404)
            : $this->data($result);
    }

    public function store(Request $request, string $projectId, string $drawingId, string $revisionId, DesignSiteNoteService $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'category' => ['required', Rule::in(DesignSiteNoteService::CATEGORIES)],
            'title' => ['required', 'string', 'min:1', 'max:120'],
            'body' => ['required', 'string', 'min:1', 'max:2000'],
            'anchor' => ['nullable', 'array:x,y,z'],
            'anchor.x' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
            'anchor.y' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
            'anchor.z' => ['required_with:anchor', 'numeric', 'between:-1000000000,1000000000'],
        ]);
        $anchor = $input['anchor'] ?? null;
        $result = $service->create($user, $projectId, $drawingId, $revisionId, [
            'command_id' => $input['command_id'],
            'category' => $input['category'],
            'title' => trim($input['title']),
            'body' => trim($input['body']),
            'anchor' => $anchor === null ? null : ['x' => (float) $anchor['x'], 'y' => (float) $anchor['y'], 'z' => (float) $anchor['z']],
        ]);

        return match ($result['status']) {
            'created' => $this->data(['note' => $result['note']], 201),
            'replayed' => $this->data(['note' => $result['note']]),
            'forbidden' => $this->error('DESIGN_SITE_NOTE_FORBIDDEN', 'You may read but not change site notes on this drawing.', 403),
            'conflict' => $this->error('DESIGN_SITE_NOTE_COMMAND_CONFLICT', 'This command identifier was already used for a different note.', 409),
            default => $this->error('DESIGN_SITE_NOTES_NOT_FOUND', 'Design site notes are unavailable.', 404),
        };
    }

    public function withdraw(Request $request, string $projectId, string $drawingId, string $revisionId, string $noteId, DesignSiteNoteService $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->validate(['reason' => ['required', 'string', 'min:1', 'max:500']]);
        $result = $service->withdraw($user, $projectId, $drawingId, $revisionId, $noteId, trim($input['reason']));

        return match ($result['status']) {
            'withdrawn', 'replayed' => $this->data(['note' => $result['note']]),
            'forbidden' => $this->error('DESIGN_SITE_NOTE_FORBIDDEN', 'You may read but not change site notes on this drawing.', 403),
            default => $this->error('DESIGN_SITE_NOTES_NOT_FOUND', 'Design site notes are unavailable.', 404),
        };
    }

    /** @param array<string, mixed> $data */
    private function data(array $data, int $status = 200): JsonResponse
    {
        return response()->json(['data' => $data, 'meta' => $this->meta()], $status, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => $this->meta(),
        ], $status, ['Cache-Control' => 'private, no-store, max-age=0']);
    }

    /** @return array{correlation_id: string, data_as_of: string} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
    }
}
