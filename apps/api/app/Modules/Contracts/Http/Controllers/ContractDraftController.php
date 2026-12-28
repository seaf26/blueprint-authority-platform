<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Http\PaymentRulesInput;
use App\Modules\Contracts\Services\ContractDraftAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/** Contract draft from the accepted Letter of Award: creation, bill of quantities and commercial terms. */
final class ContractDraftController extends Controller
{
    private const MAX_TERMS_BYTES = 25 * 1024 * 1024;

    public function create(Request $request, string $tenderId, ContractDraftAdministration $drafts): JsonResponse
    {
        $validator = Validator::make($request->all(), [
            'terms_file' => ['required', 'file', 'max:'.(self::MAX_TERMS_BYTES / 1024)],
            'retention_basis_points' => ['required', 'integer', 'min:0', 'max:2000'],
            'payment_period_days' => ['required', 'integer', 'min:0', 'max:365'],
            'completion_date' => ['required', 'date_format:Y-m-d', 'after:today'],
        ]);
        if ($validator->fails() || array_diff(array_keys($request->all()), ['terms_file', 'retention_basis_points', 'payment_period_days', 'completion_date']) !== []) {
            return $this->error('INVALID_REQUEST', 'The contract terms document and commercial terms are required.', 422, $validator->errors()->toArray());
        }
        $file = $request->file('terms_file');
        abort_unless($file instanceof UploadedFile, 422);

        $result = $drafts->createFromLetterOfAward(
            $this->user($request), $tenderId, $file, (int) $request->input('retention_basis_points'), (int) $request->input('payment_period_days'), (string) $request->input('completion_date'),
        );

        return match ($result['status']) {
            'created' => $this->ok($result['data'] ?? [], 201),
            'exists' => $this->ok($result['data'] ?? [], 200),
            'loa-not-accepted' => $this->error('LOA_NOT_ACCEPTED', 'The contractor has not accepted the Letter of Award.', 409),
            default => $this->denial($result['status']),
        };
    }

    public function show(Request $request, string $contractId, ContractDraftAdministration $drafts): JsonResponse
    {
        $result = $drafts->read($this->user($request), $contractId);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->denial($result['status']);
    }

    public function setBoq(Request $request, string $contractId, ContractDraftAdministration $drafts): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['items']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'items' => ['required', 'array', 'min:1', 'max:2000'],
            'items.*' => ['required', 'array:item_code,description,discipline,unit,quantity,unit_rate_minor,location'],
            'items.*.item_code' => ['required', 'string', 'min:1', 'max:128', 'regex:/^[A-Za-z0-9._\-\/ ]+$/'],
            'items.*.description' => ['required', 'string', 'min:1', 'max:500'],
            'items.*.discipline' => ['required', Rule::in(ContractDraftAdministration::DISCIPLINES)],
            'items.*.unit' => ['present', 'nullable', 'string', 'max:32'],
            'items.*.quantity' => ['required', 'string', 'regex:/^(?!0+(\.0+)?$)\d{1,21}(\.\d{1,9})?$/'],
            'items.*.unit_rate_minor' => ['required', 'integer', 'min:0', 'max:9007199254740991'],
            'items.*.location' => ['present', 'nullable', 'string', 'max:255'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The bill of quantities is invalid.', 422, $validator->errors()->toArray());
        }
        $result = $drafts->setBoq($this->user($request), $contractId, $body['items']);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->denial($result['status']);
    }

    public function setTerms(Request $request, string $contractId, ContractDraftAdministration $drafts): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['retention_basis_points', 'payment_period_days', 'completion_date']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'retention_basis_points' => ['required', 'integer', 'min:0', 'max:2000'],
            'payment_period_days' => ['required', 'integer', 'min:0', 'max:365'],
            'completion_date' => ['required', 'date_format:Y-m-d', 'after:today'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The commercial terms are invalid.', 422, $validator->errors()->toArray());
        }
        $result = $drafts->setCommercialTerms($this->user($request), $contractId, (int) $body['retention_basis_points'], (int) $body['payment_period_days'], (string) $body['completion_date']);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->denial($result['status']);
    }

    /** Spec 363. Every answer is asked for: VAT has no default, and an invalid percentage is refused rather than read as 0. */
    public function setPaymentRules(Request $request, string $contractId, ContractDraftAdministration $drafts): JsonResponse
    {
        $checked = PaymentRulesInput::check($request->json()->all());
        if ($checked['rules'] === null) {
            return $this->error('INVALID_REQUEST', 'The payment rules are invalid.', 422, $checked['errors']);
        }
        $result = $drafts->setPaymentRules($this->user($request), $contractId, $checked['rules']);

        return $result['status'] === 'ok' ? $this->ok($result['data'] ?? []) : $this->denial($result['status']);
    }

    private function user(Request $request): User
    {
        $user = $request->user();
        abort_unless($user instanceof User, 401);

        return $user;
    }

    private function denial(string $status): JsonResponse
    {
        return match ($status) {
            'inaccessible' => $this->error('NOT_FOUND', 'The tender or contract was not found.', 404),
            'not-draft' => $this->error('CONTRACT_NOT_DRAFT', 'Only a Draft contract can be edited.', 409),
            'sla-configured' => $this->error('SLA_CONFIGURED', 'The inspection SLA is already configured, so the bill of quantities is locked.', 409),
            'rules-exceed-work' => $this->error('PAYMENT_RULES_EXCEED_WORK', 'Recovery, retention and deductions together cannot be more than 100% of the work.', 422),
            'invalid-items' => $this->error('INVALID_ITEMS', 'Item codes must be unique and at least one line is required.', 422),
            default => $this->error('FORBIDDEN', 'Current Owner procurement authority for this contract is required.', 403),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data, int $status = 200): JsonResponse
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
