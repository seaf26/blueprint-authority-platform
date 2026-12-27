<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ApproveIpcOwnerInstruction;
use App\Modules\Payments\Services\CertificateCalculation;
use App\Modules\Payments\Services\ReadPaymentCertificates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

/** Payment certificates worked out from the contract's payment rules (spec 363). */
final class PaymentCertificateController extends Controller
{
    private const FIELDS = ['command_id', 'expected_business_version', 'expected_concurrency_version', 'calculation_digest', 'different_amount_minor', 'reason', 'evidence_file_version_id'];

    public function index(Request $request, string $contractId, ReadPaymentCertificates $certificates): JsonResponse
    {
        return $this->read($request, static fn (User $user): array => $certificates->list($user, $contractId));
    }

    public function show(Request $request, string $contractId, string $claimId, ReadPaymentCertificates $certificates): JsonResponse
    {
        return $this->read($request, static fn (User $user): array => $certificates->show($user, $contractId, $claimId));
    }

    public function approve(Request $request, string $contractId, string $claimId, ApproveIpcOwnerInstruction $approve): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current Owner approval authority is required.', 403);
        }
        $body = $request->all();
        $validator = Validator::make($body, [
            'command_id' => ['required', 'uuid'],
            'expected_business_version' => ['required', 'integer', 'min:1'],
            'expected_concurrency_version' => ['required', 'integer', 'min:1'],
            'calculation_digest' => ['required', 'string', 'regex:/^[a-f0-9]{64}$/'],
            'different_amount_minor' => ['nullable', 'integer', 'min:1', 'max:99999999999999'],
            'reason' => ['nullable', 'string', 'max:2000'],
            'evidence_file_version_id' => ['nullable', 'uuid'],
        ]);
        if ($validator->fails() || array_diff(array_keys($body), self::FIELDS) !== []) {
            return $this->error('VALIDATION_FAILED', 'The approval contains unsupported, missing or invalid fields.', 422);
        }
        $different = isset($body['different_amount_minor']) ? (int) $body['different_amount_minor'] : null;
        $reason = trim((string) ($body['reason'] ?? ''));
        if (($different !== null) !== ($reason !== '')) {
            return $this->error('REASON_REQUIRED', 'A different amount needs a reason, and a reason belongs to a different amount.', 422);
        }

        $result = $approve->execute($user, [
            'command_id' => $body['command_id'], 'claim_id' => $claimId,
            'expected_business_version' => (int) $body['expected_business_version'], 'expected_concurrency_version' => (int) $body['expected_concurrency_version'],
            'retry_key' => 'certificate.'.$body['command_id'],
            'approved_payable_minor' => null, 'approved_payable_currency' => null,
            'approved_payable_evidence_file_version_id' => $body['evidence_file_version_id'] ?? null,
            'certificate' => [
                'contract_id' => $contractId, 'calculation_digest' => $body['calculation_digest'],
                'different_amount_minor' => $different, 'reason' => $reason === '' ? null : $reason,
            ],
        ]);

        return match ($result['status']) {
            'instruction-issued', 'replayed' => response()->json(['data' => [
                'claim_id' => $claimId, 'outcome' => $result['result']['outcome'],
                'certificate_number' => $result['result']['certificate']['certificateNumber'],
                'calculated_minor' => $result['result']['certificate']['calculatedMinor'],
                'approved_minor' => $result['result']['certificate']['approvedMinor'],
            ]], $result['status'] === 'replayed' ? 200 : 201),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'Only the Owner CEO or Owner Finance may approve, and not someone who claimed, checked or certified this claim.', 403),
            'calculation-changed' => $this->error('CALCULATION_CHANGED', 'The calculation changed since it was shown. Nothing was saved.', 409),
            CertificateCalculation::BLOCKED_ADVANCE => $this->error('ADVANCE_UNPAID', 'The advance payment must be paid in full before the first certificate is approved.', 409),
            CertificateCalculation::BLOCKED_PRICES => $this->error('PRICES_MISSING', 'A bill item on this claim has no contract rate.', 409),
            'amount-not-different' => $this->error('AMOUNT_NOT_DIFFERENT', 'This is the calculated amount. Approve it without a reason.', 422),
            'reason-required' => $this->error('REASON_REQUIRED', 'A different amount needs a reason.', 422),
            'payable-source-invalid' => $this->error('PAYABLE_SOURCE_UNAVAILABLE', 'The file is not an approval file of this claim.', 422),
            'qs-decision-required', 're-certification-required' => $this->error('CERTIFICATION_REQUIRED', 'The Quantity Surveyor and the Resident Engineer must certify the claim first.', 409),
            'owner-dispute-open' => $this->error('OWNER_DISPUTE_OPEN', 'The Resident Engineer must answer the Owner\'s dispute first.', 409),
            default => $this->error('VERSION_CONFLICT', 'The claim changed or was already approved.', 409),
        };
    }

    /** @param callable(User):array{status:string,data?:array<string,mixed>} $read */
    private function read(Request $request, callable $read): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $read($user) : ['status' => 'not-found'];
        if ($result['status'] !== 'ok') {
            return $this->error('NOT_FOUND', 'The requested payment certificates are unavailable.', 404);
        }

        return response()->json(['data' => $result['data']], 200, ['Cache-Control' => 'private, no-store']);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
