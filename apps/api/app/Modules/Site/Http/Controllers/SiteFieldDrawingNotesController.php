<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignSiteNoteOperations;
use App\Modules\Site\Services\SiteFieldDrawingNotes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class SiteFieldDrawingNotesController extends Controller
{
    public function index(Request $request, string $contractId, string $shopDrawingId, SiteFieldDrawingNotes $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $result = $service->list($user, $contractId, $shopDrawingId);

        return $result === null
            ? $this->error('FIELD_DRAWING_NOTES_NOT_FOUND', 'Field drawing notes are unavailable.', 404)
            : $this->data($result);
    }

    public function store(Request $request, string $contractId, string $shopDrawingId, SiteFieldDrawingNotes $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->validate([
            'command_id' => ['required', 'uuid'],
            'category' => ['required', Rule::in(DesignSiteNoteOperations::CATEGORIES)],
            'title' => ['required', 'string', 'min:1', 'max:120'],
            'body' => ['required', 'string', 'min:1', 'max:2000'],
        ]);
        $result = $service->create($user, $contractId, $shopDrawingId, [
            'command_id' => $input['command_id'],
            'category' => $input['category'],
            'title' => trim($input['title']),
            'body' => trim($input['body']),
        ]);

        return match ($result['status']) {
            'created' => $this->data(['note' => $result['note']], 201),
            'replayed' => $this->data(['note' => $result['note']]),
            'forbidden' => $this->error('FIELD_DRAWING_NOTE_FORBIDDEN', 'You may read but not change notes on this drawing.', 403),
            'conflict' => $this->error('FIELD_DRAWING_NOTE_COMMAND_CONFLICT', 'This command identifier was already used for a different note.', 409),
            default => $this->error('FIELD_DRAWING_NOTES_NOT_FOUND', 'Field drawing notes are unavailable.', 404),
        };
    }

    public function withdraw(Request $request, string $contractId, string $shopDrawingId, string $noteId, SiteFieldDrawingNotes $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $input = $request->validate(['reason' => ['required', 'string', 'min:1', 'max:500']]);
        $result = $service->withdraw($user, $contractId, $shopDrawingId, $noteId, trim($input['reason']));

        return match ($result['status']) {
            'withdrawn', 'replayed' => $this->data(['note' => $result['note']]),
            'forbidden' => $this->error('FIELD_DRAWING_NOTE_FORBIDDEN', 'You may read but not change notes on this drawing.', 403),
            default => $this->error('FIELD_DRAWING_NOTES_NOT_FOUND', 'Field drawing notes are unavailable.', 404),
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
