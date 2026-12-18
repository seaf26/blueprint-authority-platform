<?php

namespace App\Modules\Tender\Access;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Public or invite-only tenders (spec 360 part 1). */
final class TenderAccessController extends Controller
{
    public function contractorCompanies(Request $request, TenderAccess $access): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $access->contractorCompanies($user) : ['status' => 'inaccessible']);
    }

    public function saveIntent(Request $request, string $projectId, TenderAccess $access): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_IDEMPOTENCY_KEY', 'Send the Idempotency-Key the tender will be published with.', 422);
        }
        $required = ['companyIds', 'visibility'];
        if (! $user instanceof User || array_diff($required, $keys) !== [] || array_diff($keys, [...$required, 'invitees', 'message']) !== []
            || ! is_string($input['visibility']) || ! is_array($input['companyIds']) || ! array_is_list($input['companyIds'])
            || ! is_array($input['invitees'] ?? []) || ! (is_string($input['message'] ?? null) || ($input['message'] ?? null) === null)) {
            return $this->error('VALIDATION_FAILED', 'Send visibility and companyIds, and optionally invitees and message.', 422);
        }

        return $this->respond($access->saveIntent(
            $user, $projectId, $commandId, $input['visibility'], $input['companyIds'], $input['invitees'] ?? [], $input['message'] ?? null,
        ));
    }

    public function show(Request $request, string $projectId, string $tenderId, TenderAccess $access): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $access->read($user, $projectId, $tenderId) : ['status' => 'inaccessible']);
    }

    public function invite(Request $request, string $projectId, string $tenderId, TenderAccess $access): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        if (! $user instanceof User || ! in_array('companyIds', $keys, true) || array_diff($keys, ['companyIds', 'invitees', 'message']) !== []
            || ! is_array($input['companyIds']) || ! array_is_list($input['companyIds']) || ! is_array($input['invitees'] ?? [])
            || ! (is_string($input['message'] ?? null) || ($input['message'] ?? null) === null)) {
            return $this->error('VALIDATION_FAILED', 'Send companyIds, and optionally invitees and message.', 422);
        }

        return $this->respond($access->invite($user, $projectId, $tenderId, $input['companyIds'], $input['invitees'] ?? [], $input['message'] ?? null));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('COMMAND_ID_REUSED', 'This publish command was already used.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Choose contractor companies that are active on the platform.', 422),
            'email-in-use' => $this->error('EMAIL_IN_USE', 'One of the emails belongs to someone who is not a contractor.', 422),
            'blocked' => $this->error('INVITATIONS_CLOSED', 'Companies can be invited only to an invite-only tender until prequalification closes.', 422),
            default => $this->error('NOT_FOUND', 'Not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
