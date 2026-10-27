<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ManageTenderSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CreateTenderCriteriaVersionController extends Controller
{
    public function __invoke(Request $request, string $projectId, string $workFieldId, ManageTenderSetup $service): JsonResponse
    {
        if (array_keys($request->all()) !== ['standard_document']) {
            return $this->error('INVALID_REQUEST', 400);
        }
        $input = $request->validate(['standard_document' => ['required', 'array', 'min:1']]);
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId) !== 1) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 400);
        }
        $result = $service->createCriteriaVersion($user, $projectId, $workFieldId, $commandId, $input);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201), 'replayed' => response()->json(['data' => $result['data']]),
            'not-found' => $this->error('PROJECT_OR_WORK_FIELD_NOT_FOUND', 404), 'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 409),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
