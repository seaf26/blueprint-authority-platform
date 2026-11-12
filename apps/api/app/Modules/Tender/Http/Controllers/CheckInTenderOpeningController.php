<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\CheckInTenderOpening;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CheckInTenderOpeningController extends Controller
{
    public function __invoke(Request $request, string $tenderId, CheckInTenderOpening $service): JsonResponse
    {
        $input = $request->validate(['commandId' => ['required', 'string', 'min:3', 'max:128']]);
        if (array_diff(array_keys($request->all()), ['commandId']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->execute($user, $tenderId, $input['commandId']);

        return match ($result['status']) {
            'created' => $this->privateResponse(response()->json(['data' => $result['data']], 201)),
            'replayed' => $this->privateResponse(response()->json(['data' => $result['data']])),
            'already-attended' => $this->error('TENDER_OPENING_ALREADY_ATTENDED', 409),
            'not-scheduled' => $this->error('TENDER_OPENING_NOT_SCHEDULED', 422),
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
