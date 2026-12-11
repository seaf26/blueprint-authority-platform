<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\AskYourProject;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Spec 353: "Ask your project" for managers. Read-only answers from records the person can already open. */
final class AskYourProjectController extends Controller
{
    public function show(Request $request, string $projectId, AskYourProject $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        $result = $assistant->availability($user, $projectId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth'], 'roles' => $result['roles']]]);
    }

    public function ask(Request $request, string $projectId, AskYourProject $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->all()), ['question', 'history', 'locale']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only question, history and locale are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'question' => ['required', 'string', 'min:1', 'max:'.AskYourProject::MAX_QUESTION],
            'history' => ['nullable', 'array', 'list', 'max:16'],
            'history.*' => ['array:role,text'],
            'history.*.role' => ['required', 'in:person,assistant'],
            'history.*.text' => ['required', 'string', 'min:1', 'max:4000'],
            'locale' => ['nullable', 'in:en,ar'],
        ]);
        if ($validator->fails() || trim((string) $request->input('question')) === '') {
            return $this->error('INVALID_REQUEST', 'The question is invalid.', 422);
        }
        $history = array_map(
            static fn (array $turn): array => ['role' => $turn['role'], 'text' => trim((string) $turn['text'])],
            (array) $request->input('history', []),
        );

        $result = $assistant->ask($user, $projectId, trim((string) $request->input('question')), $history, $request->input('locale') === 'ar' ? 'ar' : 'en');

        return match ($result['status']) {
            'ready' => response()->json(['data' => [
                'answer' => $result['answer'],
                'sources' => $result['sources'],
                'remainingThisMonth' => $result['remainingThisMonth'],
            ]]),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The assistant could not answer this question.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->notFound(),
        };
    }

    private function notFound(): JsonResponse
    {
        return $this->error('PROJECT_ASSISTANT_NOT_FOUND', 'Ask your project is unavailable for the current account.', 404);
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
