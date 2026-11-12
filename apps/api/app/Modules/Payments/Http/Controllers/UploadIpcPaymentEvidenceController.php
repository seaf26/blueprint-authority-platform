<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\UploadIpcPaymentEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadIpcPaymentEvidenceController extends Controller
{
    public function payable(Request $request, string $contractId, string $ipcVersionId, UploadIpcPaymentEvidence $upload): JsonResponse
    {
        return $this->run($request, fn (User $user, int $version, int $recordVersion, string $commandId, $file) => $upload->approvedPayable($user, $contractId, $ipcVersionId, $version, $recordVersion, $commandId, $file));
    }

    public function transfer(Request $request, string $contractId, string $ipcVersionId, UploadIpcPaymentEvidence $upload): JsonResponse
    {
        return $this->run($request, fn (User $user, int $version, int $recordVersion, string $commandId, $file) => $upload->paymentTransfer($user, $contractId, $ipcVersionId, $version, $recordVersion, $commandId, $file));
    }

    private function run(Request $request, callable $execute): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || ! is_string($commandId) || ! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i', $commandId)
            || $keys !== ['businessVersion', 'expectedConcurrencyVersion', 'file'] || Validator::make($input, [
                'businessVersion' => ['required', 'integer', 'min:1'],
                'expectedConcurrencyVersion' => ['required', 'integer', 'min:1'],
                'file' => ['required', 'file', 'max:20480', 'mimes:pdf,jpg,jpeg,png'],
            ])->fails()) {
            return $this->error('INVALID_REQUEST', 'An exact IPC business version, one PDF or image evidence file, and UUID Idempotency-Key are required.', 422);
        }

        $result = $execute($user, (int) $input['businessVersion'], (int) $input['expectedConcurrencyVersion'], $commandId, $request->file('file'));

        return match ($result['status']) {
            'uploaded' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 201)->header('Cache-Control', 'private, no-store'),
            'replayed' => response()->json(['data' => ['fileVersionId' => $result['result']['file_version_id']]], 200)->header('Cache-Control', 'private, no-store'),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for different evidence bytes.', 409),
            default => $this->error('EVIDENCE_SCOPE_UNAVAILABLE', 'The exact IPC version, current role grant, or separated duty is unavailable.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
