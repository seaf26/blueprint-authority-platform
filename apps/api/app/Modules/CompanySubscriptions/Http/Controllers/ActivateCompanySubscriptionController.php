<?php

namespace App\Modules\CompanySubscriptions\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanySubscriptions\Services\ActivateCompanySubscription;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Throwable;

final class ActivateCompanySubscriptionController extends Controller
{
    public function __invoke(Request $request, string $companyId, ActivateCompanySubscription $activate): JsonResponse
    {
        $body = $request->json()->all();
        if (array_diff(array_keys($body), ['valid_until']) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, ['valid_until' => ['required', 'string', 'date']]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'A valid_until date is required.', 422, $validator->errors()->toArray());
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }
        try {
            $validUntil = CarbonImmutable::parse($body['valid_until'], 'UTC');
        } catch (Throwable) {
            return $this->error('INVALID_REQUEST', 'valid_until is not a valid date.', 422);
        }

        $result = $activate->execute($user, $companyId, $validUntil);

        return match ($result['status']) {
            'activated' => $this->ok($result['data'] ?? []),
            'denied' => $this->error('FORBIDDEN', 'A current Platform administrator account is required.', 403),
            'not-found' => $this->error('COMPANY_NOT_FOUND', 'Customer company not found.', 404),
            'company-inactive' => $this->error('COMPANY_INACTIVE', 'The company is not active.', 409),
            'period-already-covered' => $this->error('PERIOD_ALREADY_COVERED', 'The company is already covered beyond that date.', 409),
            default => $this->error('INVALID_PERIOD', 'valid_until must be in the future and within five years.', 422),
        };
    }

    /** @param array<string,mixed> $data */
    private function ok(array $data): JsonResponse
    {
        return response()->json([
            'data' => $data,
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String()],
        ])->header('Cache-Control', 'private, no-store');
    }

    /** @param array<string,mixed>|null $details */
    private function error(string $code, string $message, int $status, ?array $details = null): JsonResponse
    {
        return response()->json(['error' => array_filter(['code' => $code, 'message' => $message, 'retryable' => false, 'details' => $details])], $status)
            ->header('Cache-Control', 'private, no-store');
    }
}
