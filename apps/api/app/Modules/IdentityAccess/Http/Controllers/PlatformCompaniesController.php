<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanySubscriptions\Services\CompanySubscriptionSummaries;
use App\Modules\IdentityAccess\Models\Company;
use App\Modules\IdentityAccess\Services\CreateCustomerCompany;
use App\Modules\IdentityAccess\Services\OnboardingAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class PlatformCompaniesController extends Controller
{
    public function index(Request $request, OnboardingAdministration $administration, CompanySubscriptionSummaries $subscriptions): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User || $administration->platformAdministrator($user) === null) {
            return $this->error('FORBIDDEN', 'A current Platform administrator account is required.', 403);
        }

        $accounts = DB::table('customer_accounts')->selectRaw('company_id, COUNT(*) as total')->groupBy('company_id')->pluck('total', 'company_id');
        $pending = DB::table('company_user_invitations')->where('status', 'issued')->where('expires_at', '>', now())
            ->selectRaw('company_id, COUNT(*) as total')->groupBy('company_id')->pluck('total', 'company_id');
        $standing = $subscriptions->forAllCompanies();
        $items = Company::query()->where('company_types', 'not like', '%"Platform"%')->orderBy('label')->limit(500)->get()
            ->map(static fn (Company $company): array => [
                'company_id' => $company->id,
                'label' => $company->label,
                'company_types' => $company->company_types,
                'status' => $company->status,
                'account_count' => (int) ($accounts[$company->id] ?? 0),
                'pending_invitation_count' => (int) ($pending[$company->id] ?? 0),
                'subscription_status' => $standing[$company->id]['status'] ?? 'none',
                'subscription_valid_until' => $standing[$company->id]['valid_until'] ?? null,
            ])->all();

        return $this->ok(['items' => $items]);
    }

    public function store(Request $request, CreateCustomerCompany $create): JsonResponse
    {
        $body = $request->json()->all();
        $allowed = ['label', 'company_types', 'first_administrator_email', 'first_administrator_label'];
        if (array_diff(array_keys($body), $allowed) !== []) {
            return $this->error('INVALID_REQUEST', 'Unknown fields are not accepted.', 422);
        }
        $validator = Validator::make($body, [
            'label' => ['required', 'string', 'max:255'],
            'company_types' => ['required', 'array', 'min:1', 'max:3'],
            'company_types.*' => ['required', 'string', 'in:'.implode(',', CreateCustomerCompany::TYPES)],
            'first_administrator_email' => ['required', 'string', 'max:255', 'email'],
            'first_administrator_label' => ['required', 'string', 'max:255'],
        ]);
        if ($validator->fails()) {
            return $this->error('INVALID_REQUEST', 'The request is invalid.', 422, $validator->errors()->toArray());
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 'Authentication is required.', 401);
        }

        $result = $create->execute($user, $body['label'], $body['company_types'], $body['first_administrator_email'], $body['first_administrator_label']);

        return match ($result['status']) {
            'created' => $this->ok($result['data'] ?? [], 201),
            'denied' => $this->error('FORBIDDEN', 'A current Platform administrator account is required.', 403),
            'email-already-registered', 'email-invited-elsewhere' => $this->error('EMAIL_IN_USE', 'That email address is already registered or invited elsewhere.', 409),
            default => $this->error('INVALID_REQUEST', 'The company or administrator details are invalid.', 422),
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
