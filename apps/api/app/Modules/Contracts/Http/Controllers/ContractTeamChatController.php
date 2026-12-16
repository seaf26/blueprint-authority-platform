<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractTeamChat;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class ContractTeamChatController extends Controller
{
    public function read(Request $request, string $contractId, ContractTeamChat $chat): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if (array_diff(array_keys($request->query()), ['before', 'seen']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only the before cursor and seen are accepted.', 422);
        }
        $seen = $request->query('seen');
        if ($seen !== null && $seen !== '1') {
            return $this->error('INVALID_REQUEST', 'seen may only be 1.', 422);
        }
        $before = $request->query('before');
        if ($before !== null && (! is_string($before) || ! Str::isUuid($before))) {
            return $this->error('INVALID_REQUEST', 'The before cursor must be a message id.', 422);
        }

        $result = $chat->read($user, $contractId, $before, $seen === '1');

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data'], 'meta' => $this->meta()]),
            'invalid-cursor' => $this->error('INVALID_REQUEST', 'The before cursor is not a message of this contract.', 422),
            default => $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404),
        };
    }

    public function post(Request $request, string $contractId, ContractTeamChat $chat): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $commandId = $request->header('Idempotency-Key');
        if (! is_string($commandId) || preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId) !== 1) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'A valid Idempotency-Key header is required.', 422);
        }
        $payload = $request->json()->all();
        if (array_diff(array_keys($payload), ['body', 'linked_record']) !== []
            || (is_array($payload['linked_record'] ?? null) && array_diff(array_keys($payload['linked_record']), ['kind', 'id']) !== [])) {
            return $this->error('INVALID_REQUEST', 'Unknown fields were sent.', 422);
        }
        $validator = validator($payload, [
            'body' => ['required', 'string', 'max:'.(ContractTeamChat::BODY_MAX * 2)],
            'linked_record' => ['nullable', 'array'],
            'linked_record.kind' => ['required_with:linked_record', 'string', Rule::in(array_keys(ContractTeamChat::LINK_KINDS))],
            'linked_record.id' => ['required_with:linked_record', 'string', 'uuid'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The message is not valid.', 422, ['fields' => array_keys($validator->errors()->toArray())]);
        }
        /** @var array{body:string,linked_record?:array{kind:string,id:string}|null} $input */
        $input = $validator->validated();

        $result = $chat->post($user, $contractId, $commandId, $input);

        return match ($result['status']) {
            'accepted' => response()->json(['data' => $result['data'], 'meta' => $this->meta()], 201),
            'replayed' => response()->json(['data' => $result['data'], 'meta' => $this->meta()], 200),
            'invalid-body' => $this->error('INVALID_MESSAGE', 'Write between 1 and '.ContractTeamChat::BODY_MAX.' characters.', 422),
            'invalid-link' => $this->error('LINKED_RECORD_NOT_FOUND', 'The linked record is not part of this contract.', 422),
            'retry-conflict' => $this->error('COMMAND_ID_REUSED', 'This Idempotency-Key was already used for a different message.', 409),
            default => $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404),
        };
    }

    /** Who else is typing in this chat right now (owner request 16 Dec 2026). */
    public function typing(Request $request, string $contractId, ContractTeamChat $chat): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        if ($request->query() !== []) {
            return $this->error('INVALID_REQUEST', 'No query is accepted.', 422);
        }
        $result = $chat->typing($user, $contractId);

        return $result['status'] === 'ready'
            ? response()->json(['data' => $result['data'], 'meta' => $this->meta()])
            : $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
    }

    /** Says the caller started or stopped typing; nothing of what they type is sent. */
    public function setTyping(Request $request, string $contractId, ContractTeamChat $chat): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        $payload = $request->json()->all();
        if (array_keys($payload) !== ['typing'] || ! is_bool($payload['typing'])) {
            return $this->error('INVALID_REQUEST', 'Send only typing: true or false.', 422);
        }
        $result = $chat->setTyping($user, $contractId, $payload['typing']);

        return $result['status'] === 'ready'
            ? response()->json(['data' => ['typing' => $payload['typing']], 'meta' => $this->meta()])
            : $this->error('CONTRACT_NOT_FOUND', 'Contract not found.', 404);
    }

    /** @return array{correlation_id:string,data_as_of:string} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()];
    }

    /** @param array<string,mixed> $details */
    private function error(string $code, string $message, int $status, array $details = []): JsonResponse
    {
        $error = ['code' => $code, 'message' => $message, 'retryable' => false];
        if ($details !== []) {
            $error['details'] = $details;
        }

        return response()->json(['error' => $error, 'meta' => $this->meta()], $status);
    }
}
