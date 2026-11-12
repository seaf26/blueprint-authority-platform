<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\SetProjectRegionalSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class SetProjectRegionalSettingsController extends Controller
{
    public function __invoke(Request $request, string $projectId, SetProjectRegionalSettings $service): JsonResponse
    {
        $user = $request->user();
        $input = $request->all();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNSUPPORTED_PRINCIPAL']], 403);
        }
        if (
            array_diff(array_keys($input), ['expected_settings_version', 'timezone', 'currency', 'country']) !== []
            || ! is_int($input['expected_settings_version'] ?? null)
            || $input['expected_settings_version'] < 1
            || ! array_key_exists('timezone', $input)
            || ! array_key_exists('currency', $input)
            || ! array_key_exists('country', $input)
            || ! (is_null($input['timezone']) || is_string($input['timezone']))
            || ! (is_null($input['currency']) || is_string($input['currency']))
            || ! (is_null($input['country']) || is_string($input['country']))
            || ! SetProjectRegionalSettings::validTimezone($input['timezone'])
            || ! SetProjectRegionalSettings::validCurrency($input['currency'])
            || ! SetProjectRegionalSettings::validCountry($input['country'])
        ) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $result = $service->handle($user, $projectId, $input['expected_settings_version'], $input['timezone'], $input['currency'], $input['country'], $request->ip());
        if ($result['status'] === 'inaccessible') {
            return response()->json(['error' => ['code' => 'PROJECT_NOT_FOUND']], 404);
        }
        if ($result['status'] === 'denied') {
            return response()->json(['error' => ['code' => 'FORBIDDEN']], 403);
        }
        if ($result['status'] === 'conflict') {
            return response()->json(['error' => ['code' => 'SETTINGS_VERSION_CONFLICT']], 409);
        }

        return response()->json(['data' => ['project_id' => $projectId, 'settings_version' => $result['settingsVersion'], 'timezone' => $result['timezone'], 'currency' => $result['currency'], 'country' => $result['country']], 'meta' => ['correlation_id' => (string) Str::uuid()]]);
    }
}
