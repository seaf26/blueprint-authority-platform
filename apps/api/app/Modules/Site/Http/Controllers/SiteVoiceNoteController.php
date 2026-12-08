<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteVoiceNotes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Voice notes on Site inspection requests and daily reports (spec 302). */
final class SiteVoiceNoteController extends Controller
{
    /** 5 MB is about five minutes of phone speech; the web app stops recording at two minutes. */
    private const MAX_KILOBYTES = 5120;

    public function store(Request $request, string $contractId, string $recordType, string $recordId, SiteVoiceNotes $notes): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $commandId = (string) $request->header('Idempotency-Key', '');
        $validator = Validator::make(
            ['commandId' => $commandId, 'file' => $request->file('file'), 'keys' => array_keys($request->all())],
            [
                'commandId' => ['required', 'string', 'min:3', 'max:128'],
                'file' => ['required', 'file', 'mimetypes:'.implode(',', SiteVoiceNotes::MEDIA_TYPES), 'max:'.self::MAX_KILOBYTES],
                'keys' => ['array', 'size:1'],
                'keys.0' => ['in:file'],
            ],
        );
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }

        $result = $notes->upload($user, $contractId, $recordType, $recordId, $commandId, $request->file('file'));

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id'] ?? null]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id'] ?? null]]),
            'invalid-file' => $this->error('VALIDATION_FAILED', 422),
            'limit-reached' => $this->error('VOICE_NOTE_LIMIT_REACHED', 422),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 409),
            default => $this->error('VOICE_NOTE_NOT_FOUND', 404),
        };
    }

    public function index(Request $request, string $contractId, string $recordType, string $recordId, SiteVoiceNotes $notes): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $notes->list($user, $contractId, $recordType, $recordId);
        if ($result['status'] !== 'ready') {
            return $this->error('VOICE_NOTE_NOT_FOUND', 404);
        }

        return response()->json(['data' => $result['notes']]);
    }

    public function show(Request $request, string $contractId, string $recordType, string $recordId, string $fileVersionId, SiteVoiceNotes $notes): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $notes->open($user, $contractId, $recordType, $recordId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return $this->error('VOICE_NOTE_UNAVAILABLE', 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('VOICE_NOTE_NOT_FOUND', 404);
        }

        $stream = $result['stream'];

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }, 200, [
            'Content-Type' => $result['mediaType'],
            'Content-Length' => (string) $result['bytes'],
            'Content-Disposition' => 'inline; filename="voice-note"',
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The requested Site voice note is unavailable.', 'retryable' => $status === 503], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
