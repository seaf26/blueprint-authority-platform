<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\SetProjectUiLocale;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class SetProjectUiLocaleController extends Controller
{
    public function __invoke(Request $request, string $projectId, SetProjectUiLocale $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNSUPPORTED_PRINCIPAL']], 403);
        }

        $input = $request->all();
        if (array_diff(array_keys($input), ['expected_settings_version', 'ui_locale']) !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $validator = Validator::make($input, [
            'expected_settings_version' => ['required', 'integer', 'min:1'],
            'ui_locale' => ['present', 'nullable', 'string', 'in:en,ar'],
        ]);
        if ($validator->fails()) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST', 'field_errors' => $validator->errors()]], 422);
        }

        $result = $service->handle($user, $projectId, (int) $input['expected_settings_version'], $input['ui_locale'], $request->ip());
        if ($result['status'] === 'inaccessible') {
            return response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND']], 404);
        }
        if ($result['status'] === 'denied') {
            return response()->json(['error' => ['code' => 'FORBIDDEN']], 403);
        }
        if ($result['status'] === 'conflict') {
            return response()->json(['error' => ['code' => 'SETTINGS_VERSION_CONFLICT']], 409);
        }

        return response()->json(['data' => [
            'project_id' => $projectId,
            'settings_version' => $result['settingsVersion'],
            'ui_locale' => $result['locale'],
        ], 'meta' => ['correlation_id' => (string) Str::uuid()]]);
    }
}
