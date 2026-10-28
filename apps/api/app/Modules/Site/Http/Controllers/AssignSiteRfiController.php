<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\AssignSiteRfi;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class AssignSiteRfiController extends Controller
{
    private const KEYS = ['target', 'contractId', 'assignedCustomerAccountId'];

    public function __invoke(Request $request, string $rfiId, AssignSiteRfi $assign): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Consultant authority is required.', 403);
        }
        $input = $request->all();
        $provided = array_keys($input);
        $expected = self::KEYS;
        sort($provided);
        sort($expected);
        if ($provided !== $expected) {
            return $this->error('VALIDATION_FAILED', 'The request body contains unsupported or missing fields.', 400);
        }
        $validator = Validator::make($input, ['target' => ['required', 'array:recordType,recordId,businessVersion'], 'target.recordType' => ['required', 'in:site-rfi'], 'target.recordId' => ['required', 'uuid', 'in:'.$rfiId], 'target.businessVersion' => ['required', 'integer', 'min:1'], 'contractId' => ['required', 'uuid'], 'assignedCustomerAccountId' => ['required', 'uuid']]);
        $commandId = $request->header('Idempotency-Key');
        $ifMatch = $request->header('If-Match');
        if ($validator->fails() || ! is_string($commandId) || mb_strlen($commandId) < 3 || mb_strlen($commandId) > 128 || ! is_string($ifMatch) || preg_match('/^"([1-9][0-9]*)"$/', $ifMatch, $matches) !== 1 || (int) $matches[1] !== (int) $input['target']['businessVersion']) {
            return $this->error('VALIDATION_FAILED', 'The request body, Idempotency-Key, or exact If-Match business version is invalid.', 400);
        }
        $result = $assign->execute($user, ['command_id' => $commandId, 'rfi_id' => $rfiId, 'contract_id' => $input['contractId'], 'business_version' => (int) $input['target']['businessVersion'], 'assigned_account_id' => $input['assignedCustomerAccountId']]);

        return match ($result['status']) {
            'routed' => response()->json(['data' => $result['result']], 201), 'replayed' => response()->json(['data' => $result['result']], 200), 'denied' => $this->error('FORBIDDEN', 'A current appointed Consultant Document Controller grant is required.', 403), 'source-changed', 'retry-conflict' => $this->error('VERSION_CONFLICT', 'The RFI, appointment, target, or idempotency key changed.', 409), default => $this->error('NOT_FOUND', 'The requested Site RFI cannot be routed.', 404)
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
