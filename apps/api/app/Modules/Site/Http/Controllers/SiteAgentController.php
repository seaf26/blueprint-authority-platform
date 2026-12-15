<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\SiteAgent;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;

/** Spec 357: the site agent. Plans a request into site-form steps and drafts each; nothing is sent or saved. */
final class SiteAgentController extends Controller
{
    public function show(Request $request, SiteAgent $agent): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }

        return response()->json(['data' => $agent->places($user)]);
    }

    public function plan(Request $request, string $contractId, SiteAgent $agent): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current customer authority is required.', 403);
        }
        if (array_diff(array_keys($request->all()), ['request', 'locale', 'photo']) !== []) {
            return $this->error('INVALID_REQUEST', 'Only request, locale and one photo are accepted.', 422);
        }
        $validator = Validator::make($request->all(), [
            'request' => ['required', 'string', 'min:1', 'max:'.SiteAgent::MAX_REQUEST],
            'locale' => ['nullable', 'in:en,ar'],
            'photo' => ['nullable', 'file', 'mimetypes:image/jpeg,image/png,image/webp', 'max:5120'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The agent request is invalid.', 422);
        }
        $photo = $request->file('photo');

        $result = $agent->plan(
            $user,
            $contractId,
            trim((string) $request->input('request')),
            $photo instanceof UploadedFile ? $photo : null,
            $request->input('locale') === 'ar' ? 'ar' : 'en',
        );

        return match ($result['status']) {
            'ready' => response()->json(['data' => [
                'reply' => $result['reply'],
                'steps' => $result['steps'],
                'remainingThisMonth' => $result['remainingThisMonth'],
            ]]),
            'declined' => $this->error('ASSISTANT_DECLINED', 'The agent could not help with this request.', 422),
            'limit-reached' => $this->error('ASSISTANT_LIMIT_REACHED', 'This company has used its assistant answers for this month.', 429),
            'model-failed' => $this->error('ASSISTANT_UNAVAILABLE', 'The agent did not answer. Try again.', 503, true),
            'unavailable' => $this->error('ASSISTANT_DISABLED', 'The assistant is turned off.', 404),
            default => $this->error('AGENT_NOT_FOUND', 'The agent is unavailable for this contract.', 404),
        };
    }

    private function error(string $code, string $message, int $status, bool $retryable = false): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => $retryable]], $status);
    }
}
