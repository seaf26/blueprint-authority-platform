<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ContractSigning;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class ContractSigningController extends Controller
{
    public function __invoke(Request $request, string $contractId, ContractSigning $signing): JsonResponse
    {
        $body = $request->json()->all();
        $validator = Validator::make($body, ['content_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/']]);
        if ($validator->fails() || array_diff(array_keys($body), ['content_digest']) !== []) {
            return $this->error('INVALID_REQUEST', 'The exact content digest is required.', 422);
        }
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        $result = $signing->sign($user, $contractId, $body['content_digest']);

        return match ($result['status']) {
            'signed' => $this->ok($result['data'] ?? [], ($result['data']['outcome'] ?? '') === 'unchanged' ? 200 : 201),
            'inaccessible' => $this->error('NOT_FOUND', 'The contract was not found.', 404),
            'not-draft' => $this->error('CONTRACT_NOT_DRAFT', 'Only a Draft contract can be signed.', 409),
            'content-changed' => $this->error('CONTENT_CHANGED', 'The contract content changed. Review it again before signing.', 409),
            'not-ready' => $this->error('SIGNING_BLOCKED', 'The contract is not ready to sign.', 422, ['blockers' => $result['data']['blockers'] ?? []]),
            default => $this->error('FORBIDDEN', 'Current Owner CEO or awarded Contractor Director authority for this contract is required.', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data, int $status): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ], $status)->header('Cache-Control', 'private, no-store');
    }

    /** @param array<string,mixed>|null $details */
    private function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => false, 'details' => $details])], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
