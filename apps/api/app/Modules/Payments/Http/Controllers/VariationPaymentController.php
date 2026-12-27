<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\VariationPayments;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Paying approved variations (spec 363, part 4). */
final class VariationPaymentController extends Controller
{
    public function index(Request $request, string $contractId, VariationPayments $variations): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $variations->list($user, $contractId) : ['status' => 'not-found'];
        if ($result['status'] !== 'ok') {
            return $this->error('NOT_FOUND', 'The requested variation payments are unavailable.', 404);
        }

        return response()->json(['data' => $result['data']], 200, ['Cache-Control' => 'private, no-store']);
    }

    public function claim(Request $request, string $contractId, VariationPayments $variations): JsonResponse
    {
        $body = $this->body($request, [
            'command_id' => ['required', 'uuid'],
            'variation_order_id' => ['required', 'uuid'],
            'percent_basis_points' => ['required', 'integer', 'min:1', 'max:10000'],
        ]);
        if ($body === null) {
            return $this->invalid();
        }

        return $this->answer($variations->claim($request->user(), $contractId, $body['command_id'], $body['variation_order_id'], (int) $body['percent_basis_points']));
    }

    public function check(Request $request, string $contractId, string $claimId, VariationPayments $variations): JsonResponse
    {
        $body = $this->decision($request);

        return $body === null ? $this->invalid() : $this->answer($variations->check($request->user(), $contractId, $claimId, $body[0], $body[1]));
    }

    public function certify(Request $request, string $contractId, string $claimId, VariationPayments $variations): JsonResponse
    {
        $body = $this->decision($request);

        return $body === null ? $this->invalid() : $this->answer($variations->certify($request->user(), $contractId, $claimId, $body[0], $body[1]));
    }

    public function sendBack(Request $request, string $contractId, string $claimId, VariationPayments $variations): JsonResponse
    {
        $body = $this->body($request, ['reason' => ['required', 'string', 'max:2000']]);
        if ($body === null || trim($body['reason']) === '') {
            return $this->invalid();
        }

        return $this->answer($variations->sendBack($request->user(), $contractId, $claimId, trim($body['reason'])));
    }

    /** @return array{0:int,1:?string}|null */
    private function decision(Request $request): ?array
    {
        $body = $this->body($request, [
            'percent_basis_points' => ['required', 'integer', 'min:0', 'max:10000'],
            'reason' => ['nullable', 'string', 'max:2000'],
        ]);
        $reason = trim((string) ($body['reason'] ?? ''));

        return $body === null ? null : [(int) $body['percent_basis_points'], $reason === '' ? null : $reason];
    }

    /**
     * @param  array<string,list<string>>  $rules
     * @return array<string,mixed>|null
     */
    private function body(Request $request, array $rules): ?array
    {
        $body = $request->all();
        if (! $request->user() instanceof User || Validator::make($body, $rules)->fails() || array_diff(array_keys($body), array_keys($rules)) !== []) {
            return null;
        }

        return $body;
    }

    /** @param array{status:string,claim_id?:string} $result */
    private function answer(array $result): JsonResponse
    {
        return match ($result['status']) {
            'claimed' => response()->json(['data' => ['claim_id' => $result['claim_id'], 'outcome' => 'committed']], 201),
            'checked', 'certified', 'sent-back' => response()->json(['data' => ['outcome' => 'committed']], 201),
            'replayed' => response()->json(['data' => ['outcome' => 'historical-result', ...array_intersect_key($result, ['claim_id' => true])]]),
            'denied' => $this->error('FORBIDDEN', 'Your role cannot take this step.', 403),
            'not-found' => $this->error('NOT_FOUND', 'The variation or its claim is unavailable.', 404),
            'no-rules' => $this->error('NO_PAYMENT_RULES', 'This contract has no payment rules yet.', 409),
            'not-approved' => $this->error('NOT_APPROVED', 'Both approvals of the variation must be recorded first.', 409),
            'value-unclear' => $this->error('VALUE_UNCLEAR', 'The variation value or currency is not clear. Revise it and approve it again.', 409),
            'claim-open' => $this->error('CLAIM_OPEN', 'This variation already has a claim waiting.', 409),
            'percent-invalid' => $this->error('PERCENT_INVALID', 'The % done cannot be below what was already approved, above what was claimed, or above 100.', 422),
            'reason-required' => $this->error('REASON_REQUIRED', 'A lower % needs a reason.', 422),
            'check-required' => $this->error('CHECK_REQUIRED', 'The Quantity Surveyor must check the claim first.', 409),
            default => $this->error('VERSION_CONFLICT', 'The claim changed. Look again.', 409),
        };
    }

    private function invalid(): JsonResponse
    {
        return $this->error('VALIDATION_FAILED', 'The request contains unsupported, missing or invalid fields.', 422);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
