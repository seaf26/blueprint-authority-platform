<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\VerifySiteSystemOutage;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class VerifySiteSystemOutageController extends Controller
{
    public function __invoke(Request $request, string $contractId, VerifySiteSystemOutage $verify): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner administrator authority is required.', 403);
        }
        $input = $request->all();
        $expectedFields = ['target', 'startAt', 'endAt', 'evidenceFileVersionId'];
        $providedFields = array_keys($input);
        sort($expectedFields);
        sort($providedFields);
        if ($providedFields !== $expectedFields) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, [
            'target' => ['required', 'array:recordType,recordId,businessVersion'],
            'target.recordType' => ['required', 'in:system-outage'],
            'target.recordId' => ['required', 'uuid'],
            'target.businessVersion' => ['required', 'integer', 'in:1'],
            'startAt' => ['required', 'date'], 'endAt' => ['required', 'date'],
            'evidenceFileVersionId' => ['required', 'uuid'],
        ]);
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request body is invalid.', 400);
        }
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if (! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128
            || ! is_string($ifMatch) || $ifMatch !== '"1"') {
            return $this->error('VALIDATION_FAILED', 'Idempotency-Key and an exact If-Match business version are required.', 400);
        }

        $result = $verify->execute($user, [
            'command_id' => $commandId, 'target_id' => $input['target']['recordId'], 'target_business_version' => 1,
            'contract_id' => $contractId, 'started_at' => $input['startAt'], 'ended_at' => $input['endAt'],
            'evidence_file_version_id' => $input['evidenceFileVersionId'],
        ]);

        return match ($result['status']) {
            'committed' => response()->json(['data' => $result['result']], 201),
            'replayed' => response()->json(['data' => $result['result']], 200),
            'denied' => $this->error('FORBIDDEN', 'A current Owner-administrator contract grant is required.', 403),
            'invalid-interval' => $this->error('VALIDATION_FAILED', 'The verified outage interval is invalid.', 400),
            'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The evidence source or idempotency command changed.', 409),
            default => $this->error('NOT_FOUND', 'The requested Contract is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
