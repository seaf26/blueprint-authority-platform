<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ContractStaffTasks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** Staff tasks on a contract's site (owner decision 11 Dec 2026): list, give, change, files. */
final class ContractStaffTaskController extends Controller
{
    private const MAX_KILOBYTES = 20480;

    public function index(Request $request, string $contractId, ContractStaffTasks $tasks): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $tasks->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, ContractStaffTasks $tasks): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Sign in again.', 401);
        }

        return $this->respond($tasks->give($user, $contractId, $request->json()->all()));
    }

    public function update(Request $request, string $contractId, string $taskId, ContractStaffTasks $tasks): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Sign in again.', 401);
        }

        return $this->respond($tasks->change($user, $contractId, $taskId, $request->json()->all()));
    }

    public function attach(Request $request, string $contractId, string $taskId, ContractStaffTasks $tasks): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Sign in again.', 401);
        }
        $commandId = (string) $request->header('Idempotency-Key', '');
        $validator = Validator::make(
            ['commandId' => $commandId, 'file' => $request->file('file'), 'keys' => array_keys($request->all())],
            [
                'commandId' => ['required', 'string', 'min:3', 'max:128'],
                'file' => ['required', 'file', 'max:'.self::MAX_KILOBYTES],
                'keys' => ['array', 'size:1'],
                'keys.0' => ['in:file'],
            ],
        );
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'Send one file (PDF, picture, Word, Excel or text, up to 20 MB) with an Idempotency-Key.', 422);
        }

        $result = $tasks->attach($user, $contractId, $taskId, $commandId, $request->file('file'));

        return match ($result['status']) {
            'limit-reached' => $this->error('TASK_FILE_LIMIT_REACHED', 'A task keeps up to 5 files on each side.', 422),
            'conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'This upload key was already used for a different file.', 409),
            default => $this->respond($result),
        };
    }

    public function file(Request $request, string $contractId, string $taskId, string $fileVersionId, ContractStaffTasks $tasks): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Sign in again.', 401);
        }
        $result = $tasks->open($user, $contractId, $taskId, $fileVersionId);
        if ($result['status'] === 'unavailable') {
            return response()->json(['error' => ['code' => 'TASK_FILE_UNAVAILABLE', 'message' => 'The file cannot be read right now.', 'retryable' => true]], 503);
        }
        if ($result['status'] !== 'ready') {
            return $this->error('NOT_FOUND', 'The task file is not available.', 404);
        }
        $stream = $result['stream'];
        $filename = preg_replace('/[^A-Za-z0-9._ -]/', '_', $result['filename']) ?: 'task-file';

        return response()->stream(function () use ($stream): void {
            try {
                fpassthru($stream);
            } finally {
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
        }, 200, [
            'Content-Type' => $result['mediaType'],
            'Content-Length' => (string) $result['bytes'],
            'Content-Disposition' => 'attachment; filename="'.$filename.'"; filename*=UTF-8\'\''.rawurlencode($result['filename']),
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'created' => response()->json(['data' => $result['result'] ?? []], 201)->header('Cache-Control', 'private, no-store'),
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'The task changed. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed in the task.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the site manager gives, cancels or moves a task; only the person given it marks it done.', 403),
            default => $this->error('NOT_FOUND', 'The task list is not available.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
