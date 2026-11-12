<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ConfigureTenderOpening;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ConfigureTenderOpeningController extends Controller
{
    public function __invoke(Request $request, string $tenderId, ConfigureTenderOpening $service): JsonResponse
    {
        $input = $request->validate([
            'commandId' => ['required', 'string', 'min:3', 'max:128'],
            'expectedVersion' => ['required', 'integer', 'min:0'],
            'chairAccountId' => ['required', 'uuid'],
            'memberAccountIds' => ['required', 'array', 'min:1', 'max:100'],
            'memberAccountIds.*' => ['required', 'uuid', 'distinct'],
            'requiredAttendance' => ['required', 'integer', 'min:1', 'max:100'],
            'openingAt' => ['required', 'date_format:Y-m-d\TH:i:sP'],
        ]);
        if (array_diff(array_keys($request->all()), ['commandId', 'expectedVersion', 'chairAccountId', 'memberAccountIds', 'requiredAttendance', 'openingAt']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }

        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->execute($user, $tenderId, [
            'command_id' => $input['commandId'], 'expected_version' => $input['expectedVersion'],
            'chair_account_id' => $input['chairAccountId'], 'member_account_ids' => $input['memberAccountIds'],
            'required_attendance' => $input['requiredAttendance'], 'opening_at' => $input['openingAt'],
        ]);

        return match ($result['status']) {
            'created' => $this->privateResponse(response()->json(['data' => $result['data']], 201)),
            'replayed' => $this->privateResponse(response()->json(['data' => $result['data']])),
            'invalid-committee' => $this->error('TENDER_OPENING_GUARD_FAILED', 422),
            'invalid-schedule' => $this->error('TENDER_OPENING_SCHEDULE_INVALID', 422),
            'version-conflict' => $this->privateResponse(response()->json(['error' => ['code' => 'VERSION_CONFLICT', 'current_version' => $result['current_version'], 'retryable' => true]], 409)),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'inaccessible' => $this->error('TENDER_NOT_FOUND', 404),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function privateResponse(JsonResponse $response): JsonResponse
    {
        return $response->header('Cache-Control', 'private, no-store');
    }

    private function error(string $code, int $status): JsonResponse
    {
        return $this->privateResponse(response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status));
    }
}
