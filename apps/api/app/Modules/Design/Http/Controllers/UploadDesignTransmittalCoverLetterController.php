<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Services\DesignTransmittalService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

final class UploadDesignTransmittalCoverLetterController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $transmittalId, DesignTransmittalService $service): JsonResponse
    {
        $unknownKeys = array_diff(array_merge(array_keys($request->input()), array_keys($request->allFiles())), ['commandId', 'file']);
        $input = $request->validate(['commandId' => ['required', 'uuid'], 'file' => ['required', 'file']]);
        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }
        $user = $request->user();
        $file = $request->file('file');
        if (! $user instanceof User || ! $file instanceof UploadedFile) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $service->uploadCoverLetter($user, $projectId, $transmittalId, $input['commandId'], $file);

        return match ($outcome['status']) {
            'created' => $this->record($outcome['record'], 201),
            'replayed' => $this->record($outcome['record'], 200),
            'uploaded' => $this->record($outcome['record'], 202),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different file content.', 409),
            'denied' => $this->error('TRANSMITTAL_NOT_AVAILABLE', 'The transmittal is unavailable or inaccessible.', 404),
            default => $this->error('COVER_LETTER_NOT_ACCEPTED', 'The cover letter could not be attached to this draft.', 422),
        };
    }

    /** @param array<string, mixed>|null $record */
    private function record(?array $record, int $status): JsonResponse
    {
        return $record === null ? $this->error('SOURCE_UNAVAILABLE', 'The cover-letter result is unavailable.', 503)
            : response()->json(['data' => $record, 'meta' => $this->meta()], $status);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false], 'meta' => $this->meta()], $status);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
