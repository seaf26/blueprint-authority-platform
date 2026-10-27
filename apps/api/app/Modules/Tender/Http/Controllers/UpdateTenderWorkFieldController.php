<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ManageTenderSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class UpdateTenderWorkFieldController extends Controller
{
    public function __invoke(Request $request, string $workFieldId, ManageTenderSetup $service): JsonResponse
    {
        if ($request->all() === [] || array_diff(array_keys($request->all()), ['code', 'label', 'active']) !== []) {
            return $this->error('INVALID_REQUEST', 400);
        }
        $input = $request->validate(['code' => ['sometimes', 'string', 'min:1', 'max:64', 'regex:/^[a-z0-9][a-z0-9-]*$/'], 'label' => ['sometimes', 'string', 'min:1', 'max:160'], 'active' => ['sometimes', 'boolean']]);
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId) !== 1) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 400);
        }
        $result = $service->updateWorkField($user, $workFieldId, $commandId, $input);

        return match ($result['status']) {
            'updated', 'replayed' => response()->json(['data' => $result['data']]), 'not-found' => $this->error('WORK_FIELD_NOT_FOUND', 404),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 409), default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
