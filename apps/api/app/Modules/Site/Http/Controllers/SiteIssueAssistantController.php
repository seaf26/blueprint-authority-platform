<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\DraftSiteIssueWithAssistant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

/** Spec 351: Site Assistant for the RFI (Contractor) and NCR (resident engineer) forms. Drafts only; never sends. */
final class SiteIssueAssistantController extends Controller
{
    public function rfi(Request $request, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        return $this->show($request, 'rfi', $contractId, $assistant);
    }

    public function ncr(Request $request, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        return $this->show($request, 'ncr', $contractId, $assistant);
    }

    public function rfiDraft(Request $request, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        return $this->draft($request, 'rfi', $contractId, $assistant);
    }

    public function ncrDraft(Request $request, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        return $this->draft($request, 'ncr', $contractId, $assistant);
    }

    private function show(Request $request, string $kind, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        $result = $assistant->availability($user, $kind, $contractId);
        if ($result['status'] !== 'ready') {
            return $this->notFound($kind);
        }

        return response()->json(['data' => ['available' => $result['available'], 'remainingThisMonth' => $result['remainingThisMonth']]]);
    }

    private function draft(Request $request, string $kind, string $contractId, DraftSiteIssueWithAssistant $assistant): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        $keys = array_keys($request->all());
        if (array_diff($keys, ['message', 'history', 'current', 'locale', 'photo']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only message, history, current, locale and one photo are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'message' => ['required', 'string', 'min:1', 'max:4000'],
            'history' => ['nullable', 'string', 'max:60000'],
            'current' => ['nullable', 'string', 'max:30000'],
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
            $kind,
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
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The assistant did not answer. Try again or fill in the form yourself.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->notFound($kind),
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

    private function notFound(string $kind): JsonResponse
    {
        return $kind === 'rfi'
            ? $this->error('RFI_ASSISTANT_NOT_FOUND', 'The RFI assistant is unavailable for the current account.', 404)
            : $this->error('NCR_ASSISTANT_NOT_FOUND', 'The NCR assistant is unavailable for the current account.', 404);
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
