<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\DraftSiteInspectionWithAssistant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

/** Spec 301: Site Assistant for the Contractor inspection request form. Drafts only; never submits. */
final class SiteInspectionAssistantController extends Controller
{
    public function show(Request $request, string $contractId, DraftSiteInspectionWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $result = $assistant->availability($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error('INSPECTION_ASSISTANT_NOT_FOUND', 'The inspection assistant is unavailable for the current account.', 404);
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth']]]);
    }

    public function draft(Request $request, string $contractId, DraftSiteInspectionWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $keys = array_keys($request->all());
        if (array_diff($keys, ['message', 'history', 'locale', 'photo']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only message, history, locale and one photo are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'message' => ['required', 'string', 'min:1', 'max:2000'],
            'history' => ['nullable', 'string', 'max:30000'],
            'locale' => ['nullable', 'in:en,ar'],
            'photo' => ['nullable', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
        ]);
        $history = $this->history($request->input('history'));
        if ($validator->fails() || $history === null) {
            return $this->error('INVALID_REQUEST', 'The assistant request is invalid.', 422);
        }
        $photo = $request->file('photo');

        $result = $assistant->draft(
            $user,
            $contractId,
            trim((string) $request->input('message')),
            $history,
            $photo instanceof UploadedFile ? $photo : null,
            $request->input('locale') === 'ar' ? 'ar' : 'en',
        );

        return match ($result['status']) {
            'ready' => response()->json(['data' => [
                'reply' => $result['reply'],
                'draft' => $result['draft'],
                'observations' => $result['observations'],
                'remainingThisMonth' => $result['remainingThisMonth'],
            ]]),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The assistant could not help with this request.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant drafts for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again or fill in the form yourself.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The inspection assistant is turned off.', 404),
            default => $this->error('INSPECTION_ASSISTANT_NOT_FOUND', 'The inspection assistant is unavailable for the current account.', 404),
        };
    }

    /** @return list<array{role:'engineer'|'assistant',text:string}>|null */
    private function history(mixed $raw): ?array
    {
        if ($raw === null || $raw === '') {
            return [];
        }
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (! is_array($decoded) || ! array_is_list($decoded) || count($decoded) > 24) {
            return null;
        }
        $turns = [];
        foreach ($decoded as $turn) {
            if (! is_array($turn) || ! in_array($turn['role'] ?? null, ['engineer', 'assistant'], true)
                || ! is_string($turn['text'] ?? null) || trim($turn['text']) === '' || mb_strlen($turn['text']) > 2000) {
                return null;
            }
            $turns[] = ['role' => $turn['role'], 'text' => trim($turn['text'])];
        }

        return $turns;
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
