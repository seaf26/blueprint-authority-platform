<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\DraftDailyReportWithAssistant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

/** Spec 350: Site Assistant for the Contractor daily progress report. Drafts only; never issues. */
final class SiteDailyReportAssistantController extends Controller
{
    public function show(Request $request, string $contractId, DraftDailyReportWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $result = $assistant->availability($user, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->error('DAILY_REPORT_ASSISTANT_NOT_FOUND', 'The daily report assistant is unavailable for the current account.', 404);
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth']]]);
    }

    public function draft(Request $request, string $contractId, DraftDailyReportWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Contractor authority is required.', 403);
        }
        $keys = array_keys($request->all());
        if (array_diff($keys, ['message', 'history', 'current', 'locale', 'photo']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only message, history, current, locale and one photo are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'message' => ['required', 'string', 'min:1', 'max:4000'],
            'history' => ['nullable', 'string', 'max:60000'],
            'current' => ['nullable', 'string', 'max:40000'],
            'locale' => ['nullable', 'in:en,ar'],
            'photo' => ['nullable', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
        ]);
        $history = $this->history($request->input('history'));
        $current = $this->current($request->input('current'));
        if ($validator->fails() || $history === null || $current === null) {
            return $this->error('INVALID_REQUEST', 'The assistant request is invalid.', 422);
        }
        $photo = $request->file('photo');

        $result = $assistant->draft(
            $user,
            $contractId,
            trim((string) $request->input('message')),
            $history,
            $current,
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
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again or fill in the report yourself.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The daily report assistant is turned off.', 404),
            default => $this->error('DAILY_REPORT_ASSISTANT_NOT_FOUND', 'The daily report assistant is unavailable for the current account.', 404),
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
                || ! is_string($turn['text'] ?? null) || trim($turn['text']) === '' || mb_strlen($turn['text']) > 4000) {
                return null;
            }
            $turns[] = ['role' => $turn['role'], 'text' => trim($turn['text'])];
        }

        return $turns;
    }

    /**
     * The form as it stands. Only its shape is checked here; the service trims every value to the report's limits.
     *
     * @return array<string,mixed>|null
     */
    private function current(mixed $raw): ?array
    {
        if ($raw === null || $raw === '') {
            return [];
        }
        $decoded = is_string($raw) ? json_decode($raw, true, 8) : null;

        return is_array($decoded) && ($decoded === [] || ! array_is_list($decoded)) ? $decoded : null;
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
