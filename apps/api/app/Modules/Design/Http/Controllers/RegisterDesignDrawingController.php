<?php

namespace App\Modules\Design\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Design\Models\DesignDrawing;
use App\Modules\Design\Services\DesignDrawingRegistrationService;
use App\Modules\Design\Services\DesignDrawingSheetDetails;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class RegisterDesignDrawingController extends Controller
{
    public function __invoke(Request $request, string $projectId, DesignDrawingRegistrationService $registration): JsonResponse
    {
        $allowedKeys = ['command_id', 'discipline', 'drawing_number', 'title', 'drawing_type', ...DesignDrawingSheetDetails::FIELDS];
        $unknownKeys = array_diff(array_keys($request->all()), $allowedKeys);

        $validated = $request->validate([
            'command_id' => ['required', 'uuid'],
            'discipline' => ['required', Rule::in(['architectural', 'structural', 'mep', 'low-current', 'civil'])],
            'drawing_number' => ['required', 'string', 'min:1', 'max:128', 'regex:/\S/'],
            'title' => ['required', 'string', 'min:1', 'max:255', 'regex:/\S/'],
            'drawing_type' => ['required', 'string', 'min:1', 'max:128', 'regex:/\S/'],
            ...DesignDrawingSheetDetails::rules(),
        ]);

        if ($unknownKeys !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown request fields are not accepted.', 422);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $outcome = $registration->register($user, $projectId, [
            'command_id' => $validated['command_id'],
            'discipline' => $validated['discipline'],
            'drawing_number' => $validated['drawing_number'],
            'title' => $validated['title'],
            'drawing_type' => $validated['drawing_type'],
            ...DesignDrawingSheetDetails::fromInput($validated),
        ]);

        return match ($outcome->status) {
            'created' => $this->drawing($outcome->drawing, 201),
            'replayed' => $this->drawing($outcome->drawing, 200),
            'duplicate' => $this->error('DRAWING_NUMBER_ALREADY_EXISTS', 'This project drawing number is already registered.', 409, [
                'existing_drawing_id' => $outcome->drawing?->id,
            ]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'The command ID was already used with different input.', 409),
            'forbidden' => $this->error('DISCIPLINE_ASSIGNMENT_REQUIRED', 'An active assignment to this project discipline is required.', 403),
            'frozen' => $this->error('DISCIPLINE_FROZEN', 'A frozen discipline cannot accept new drawings.', 409),
            default => $this->error('PROJECT_NOT_FOUND', 'The project is unavailable or inaccessible.', 404),
        };
    }

    private function drawing(?DesignDrawing $drawing, int $status): JsonResponse
    {
        if ($drawing === null) {
            return $this->error('SOURCE_UNAVAILABLE', 'The drawing result is unavailable.', 503);
        }

        return response()->json([
            'data' => [
                'id' => $drawing->id,
                'project_id' => $drawing->project_id,
                'discipline' => $drawing->discipline,
                'drawing_number' => $drawing->drawing_number,
                'title' => $drawing->title,
                'drawing_type' => $drawing->drawing_type,
                ...DesignDrawingSheetDetails::of($drawing),
                'status' => $drawing->status,
                'record_version' => $drawing->record_version,
                'business_revision' => $drawing->business_revision,
            ],
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => $drawing->record_version,
            ],
        ], $status);
    }

    /** @param array<string, mixed> $details */
    private function error(string $code, string $message, int $status, array $details = []): JsonResponse
    {
        return response()->json([
            'error' => array_merge([
                'code' => $code,
                'message' => $message,
                'retryable' => false,
            ], $details),
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => now()->toIso8601String(),
                'source_version' => 1,
            ],
        ], $status);
    }
}
