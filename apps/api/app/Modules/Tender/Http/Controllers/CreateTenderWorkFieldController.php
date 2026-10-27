<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ManageTenderSetup;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CreateTenderWorkFieldController extends Controller
{
    public function __invoke(Request $request, ManageTenderSetup $service): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['code', 'label']) !== []) {
            return $this->error('INVALID_REQUEST', 400);
        }
        $input = $request->validate(['code' => ['required', 'string', 'min:1', 'max:64', 'regex:/^[a-z0-9][a-z0-9-]*$/'], 'label' => ['required', 'string', 'min:1', 'max:160']]);

        return $this->respond($request, fn (User $user, string $commandId) => $service->createWorkField($user, $commandId, $input));
    }

    /** @param \Closure(User,string):array<string,mixed> $operation */
    private function respond(Request $request, \Closure $operation): JsonResponse
    {
        $commandId = $request->header('Idempotency-Key');
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        if (! is_string($commandId) || preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId) !== 1) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 400);
        }
        $result = $operation($user, $commandId);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201), 'replayed' => response()->json(['data' => $result['data']]),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 409), default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
