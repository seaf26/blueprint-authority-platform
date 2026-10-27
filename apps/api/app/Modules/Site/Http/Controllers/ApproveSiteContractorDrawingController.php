<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ApproveSiteContractorDrawing;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ApproveSiteContractorDrawingController extends Controller
{
    /** @var list<string> */
    private const KEYS = ['target', 'decision', 'reason'];

    public function __invoke(Request $request, string $drawingId, ApproveSiteContractorDrawing $approve): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Consultant authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        sort($provided);
        $expected = self::KEYS;
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:shop-drawing'],
            'target.recordId' => ['required', 'uuid', 'in:'.$drawingId],
            'target.businessVersion' => ['required', 'integer', 'min:1'],
            'decision' => ['required', 'in:approved-for-field,rejected,revise-and-resubmit'],
            'reason' => ['required', 'string', 'min:1', 'max:10000'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if (! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1
            || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'Idempotency-Key and an exact If-Match business version are required.', 400);
        }
        $result = $approve->execute($user, [
            'command_id' => $commandId,
            'drawing_id' => $drawingId,
            'business_version' => (int) $input['target']['businessVersion'],
            'decision' => $input['decision'],
            'reason' => $input['reason'],
        ]);

        return match ($result['status']) {
            'approved', 'reviewed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current appointed and contract-scoped Consultant Site Engineer grant is required.', 403),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The drawing source, target version, or idempotency key changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Site drawing cannot be reviewed.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
