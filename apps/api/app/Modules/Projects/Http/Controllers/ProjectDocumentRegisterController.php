<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\ProjectDocumentRegister;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ProjectDocumentRegisterController extends Controller
{
    public function index(Request $request, string $projectId, ProjectDocumentRegister $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->list($user, $projectId);

        return $result['status'] === 'ok' ? response()->json(['data' => $result['data']]) : $this->error('FORBIDDEN', 403);
    }

    public function store(Request $request, string $projectId, ProjectDocumentRegister $service): JsonResponse
    {
        $input = $request->validate([
            'commandId' => ['required', 'uuid'], 'documentId' => ['required', 'uuid'],
            'kind' => ['required', 'in:boq,conditions,specifications,penaltyRules'], 'title' => ['required', 'string', 'min:1', 'max:255'],
            'expectedVersion' => ['sometimes', 'integer', 'min:0'], 'file' => ['required', 'file'],
        ]);
        if (array_diff(array_keys($request->all()), ['commandId', 'documentId', 'kind', 'title', 'expectedVersion', 'file']) !== []) {
            return $this->error('INVALID_REQUEST', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $result = $service->upload($user, $projectId, [
            'command_id' => $input['commandId'], 'document_id' => $input['documentId'], 'kind' => $input['kind'],
            'title' => $input['title'], 'expected_version' => $input['expectedVersion'] ?? 0, 'file' => $input['file'],
        ]);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201),
            'replayed' => response()->json(['data' => $result['data']]),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 409),
            'invalid' => $this->error('INVALID_REQUEST', 422),
            'inaccessible' => $this->error('PROJECT_NOT_FOUND', 404),
            default => $this->error('FORBIDDEN', 403),
        };
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => $status === 409]], $status);
    }
}
