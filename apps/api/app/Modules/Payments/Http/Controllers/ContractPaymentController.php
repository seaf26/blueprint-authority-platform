<?php

namespace App\Modules\Payments\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Payments\Services\ContractPaymentFiles;
use App\Modules\Payments\Services\ContractPayments;
use App\Modules\Payments\Services\ReadContractPayments;
use App\Modules\Payments\Services\RetentionRelease;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** The advance payment and the other payments of a contract that are not certificates (spec 363). */
final class ContractPaymentController extends Controller
{
    private const MAX_MINOR = 'max:99999999999999';

    public function show(Request $request, string $contractId, ReadContractPayments $payments): JsonResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $payments->execute($user, $contractId) : ['status' => 'not-found'];
        if ($result['status'] !== 'ok') {
            return $this->error('NOT_FOUND', 'The payments of this contract are unavailable.', 404);
        }

        return response()->json(['data' => $result['data']], 200, ['Cache-Control' => 'private, no-store']);
    }

    public function approveAdvance(Request $request, string $contractId, ContractPayments $payments): JsonResponse
    {
        return $this->command($request, [
            'command_id' => ['required', 'uuid'], 'expected_to_pay_minor' => ['required', 'integer', 'min:1', self::MAX_MINOR],
            'guarantee_file_version_id' => ['nullable', 'uuid'],
        ], static fn (User $user, array $body): array => $payments->approveAdvance($user, $contractId, [
            'command_id' => $body['command_id'], 'expected_to_pay_minor' => (int) $body['expected_to_pay_minor'],
            'guarantee_file_version_id' => $body['guarantee_file_version_id'] ?? null,
        ]));
    }

    public function approveRetention(Request $request, string $contractId, ContractPayments $payments): JsonResponse
    {
        return $this->command($request, [
            'command_id' => ['required', 'uuid'], 'part' => ['required', 'string', 'in:'.implode(',', array_keys(RetentionRelease::SEQUENCES))],
            'expected_to_pay_minor' => ['required', 'integer', 'min:1', self::MAX_MINOR],
        ], static fn (User $user, array $body): array => $payments->approveRetention($user, $contractId, [
            'command_id' => $body['command_id'], 'part' => $body['part'], 'expected_to_pay_minor' => (int) $body['expected_to_pay_minor'],
        ]));
    }

    public function approveSettlement(Request $request, string $contractId, ContractPayments $payments): JsonResponse
    {
        return $this->command($request, [
            'command_id' => ['required', 'uuid'], 'amount_minor' => ['required', 'integer', 'min:1', self::MAX_MINOR],
            'expected_unsettled_minor' => ['required', 'integer', 'min:1', self::MAX_MINOR], 'reason' => ['required', 'string', 'max:2000'],
        ], static fn (User $user, array $body): array => $payments->approveSettlement($user, $contractId, [
            'command_id' => $body['command_id'], 'amount_minor' => (int) $body['amount_minor'], 'reason' => trim((string) $body['reason']),
            'expected_unsettled_minor' => (int) $body['expected_unsettled_minor'],
        ]));
    }

    public function recordTransfer(Request $request, string $contractId, string $paymentId, ContractPayments $payments): JsonResponse
    {
        return $this->command($request, [
            'command_id' => ['required', 'uuid'], 'transfer_reference' => ['required', 'string', 'regex:/^[A-Za-z0-9][A-Za-z0-9._:\/-]{2,127}$/'],
            'amount_minor' => ['required', 'integer', 'min:1', self::MAX_MINOR], 'transferred_at' => ['required', 'date_format:Y-m-d\TH:i:sP'],
            'evidence_file_version_ids' => ['required', 'array', 'min:1', 'max:10'], 'evidence_file_version_ids.*' => ['required', 'uuid', 'distinct'],
        ], static fn (User $user, array $body): array => $payments->recordTransfer($user, $contractId, $paymentId, [
            'command_id' => $body['command_id'], 'transfer_reference' => $body['transfer_reference'], 'amount_minor' => (int) $body['amount_minor'],
            'transferred_at' => $body['transferred_at'], 'evidence_file_version_ids' => array_values($body['evidence_file_version_ids']),
        ]));
    }

    public function confirmReceipt(Request $request, string $contractId, string $transferId, ContractPayments $payments): JsonResponse
    {
        return $this->command($request, ['command_id' => ['required', 'uuid']],
            static fn (User $user, array $body): array => $payments->confirmReceipt($user, $contractId, $transferId, $body['command_id']));
    }

    public function upload(Request $request, string $contractId, ContractPaymentFiles $files): JsonResponse
    {
        $user = $request->user();
        $commandId = (string) $request->header('Idempotency-Key');
        $input = $request->all();
        if (! $user instanceof User || array_diff(array_keys($input), ['purpose', 'file']) !== [] || Validator::make($input + ['command_id' => $commandId], [
            'command_id' => ['required', 'uuid'], 'purpose' => ['required', 'in:'.implode(',', array_keys(ContractPaymentFiles::PURPOSES))],
            'file' => ['required', 'file', 'max:20480', 'mimes:pdf,jpg,jpeg,png'],
        ])->fails()) {
            return $this->error('VALIDATION_FAILED', 'One PDF or image, its purpose and an Idempotency-Key are required.', 422);
        }
        $result = $files->upload($user, $contractId, $input['purpose'], $commandId, $request->file('file'));

        return match ($result['status']) {
            'uploaded' => response()->json(['data' => ['fileVersionId' => $result['file_version_id']]], 201, ['Cache-Control' => 'private, no-store']),
            'replayed' => response()->json(['data' => ['fileVersionId' => $result['file_version_id']]], 200, ['Cache-Control' => 'private, no-store']),
            'retry-conflict' => $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was used for a different file.', 409),
            default => $this->error('NOT_FOUND', 'A file cannot be added to this payment.', 404),
        };
    }

    public function download(Request $request, string $contractId, string $fileVersionId, ContractPaymentFiles $files): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        $result = $user instanceof User ? $files->download($user, $contractId, $fileVersionId) : ['status' => 'inaccessible'];
        if ($result['status'] !== 'ready') {
            return $this->error('NOT_FOUND', 'The file is unavailable.', $result['status'] === 'unavailable' ? 503 : 404);
        }
        $stream = $result['stream'];
        $filename = trim(preg_replace('/[\x00-\x1F\x7F";\\\\]/u', '_', basename(str_replace('\\', '/', $result['filename']))) ?? '');
        if ($request->isMethod('HEAD')) {
            fclose($stream);
            $stream = null;
        }

        return response()->stream(static function () use ($stream): void {
            if (is_resource($stream)) {
                fpassthru($stream);
                fclose($stream);
            }
        }, 200, [
            'Content-Type' => $result['media_type'], 'Content-Disposition' => 'inline; filename="'.($filename === '' ? 'payment-file' : mb_substr($filename, 0, 180)).'"',
            'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0',
        ]);
    }

    /**
     * @param  array<string,list<string>>  $rules
     * @param  callable(User,array<string,mixed>):array{status:string,id?:string}  $execute
     */
    private function command(Request $request, array $rules, callable $execute): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'Current authority is required.', 403);
        }
        $body = $request->all();
        $allowed = array_values(array_filter(array_keys($rules), static fn (string $key): bool => ! str_contains($key, '*')));
        if (array_diff(array_keys($body), $allowed) !== [] || Validator::make($body, $rules)->fails()) {
            return $this->error('VALIDATION_FAILED', 'The request has missing, unsupported or invalid fields.', 422);
        }
        $result = $execute($user, $body);

        return match ($result['status']) {
            'saved', 'replayed' => response()->json(['data' => ['id' => $result['id']]], $result['status'] === 'saved' ? 201 : 200),
            'denied', 'duty-separation' => $this->error('FORBIDDEN', 'Your role cannot do this, or you already did the step before it.', 403),
            'not-found' => $this->error('NOT_FOUND', 'The payment is unavailable.', 404),
            'no-advance' => $this->error('NO_ADVANCE', 'This contract has no advance payment.', 409),
            'already-approved' => $this->error('ALREADY_APPROVED', 'This payment has already been approved.', 409),
            'retention-not-open' => $this->error('RETENTION_NOT_OPEN', 'This part of the retention cannot be returned yet.', 409),
            'nothing-held' => $this->error('NOTHING_HELD', 'No retention is held on this contract now.', 409),
            'already-received' => $this->error('ALREADY_RECEIVED', 'Receipt of this transfer is already confirmed.', 409),
            'currency-missing' => $this->error('CURRENCY_MISSING', 'The contract has no currency.', 409),
            'calculation-changed' => $this->error('CALCULATION_CHANGED', 'The amount changed since it was shown. Nothing was saved.', 409),
            'more-than-unsettled' => $this->error('MORE_THAN_UNSETTLED', 'The amount is more than what is not settled.', 422),
            'file-unavailable' => $this->error('FILE_UNAVAILABLE', 'The file does not belong to the payments of this contract.', 422),
            'duplicate-transfer' => $this->error('DUPLICATE_TRANSFER', 'This bank reference is already recorded on this payment.', 409),
            'amount-exceeds-balance' => $this->error('AMOUNT_EXCEEDS_BALANCE', 'The amount is more than what is left to pay.', 409),
            default => $this->error('VERSION_CONFLICT', 'The request conflicts with one already saved.', 409),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
