<?php

namespace App\Modules\Projects\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Projects\Services\CreateProject;
use App\Modules\Projects\Services\SetProjectRegionalSettings;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

final class CreateProjectController extends Controller
{
    public function __invoke(Request $request, CreateProject $service): JsonResponse
    {
        $body = $request->all();
        $label = is_string($body['label'] ?? null) ? trim($body['label']) : '';
        $uiLocale = $body['ui_locale'] ?? null;
        $timezone = $body['timezone'] ?? null;
        $currency = $body['currency'] ?? null;
        $country = $body['country'] ?? null;
        $countryHasIsoShape = is_string($country) && preg_match('/^[A-Z]{2}$/', $country) === 1;
        $countryUnsupported = $countryHasIsoShape && ! SetProjectRegionalSettings::validCountry($country);
        $validator = Validator::make(['label' => $label], ['label' => ['required', 'string', 'min:1', 'max:160']]);
        $commandId = $request->header('Idempotency-Key');
        if (array_diff(array_keys($body), ['label', 'ui_locale', 'timezone', 'currency', 'country']) !== [] || $validator->fails() || $label === ''
            || ! ($uiLocale === null || in_array($uiLocale, ['en', 'ar'], true))
            || ! ($timezone === null || (is_string($timezone) && SetProjectRegionalSettings::validTimezone($timezone)))
            || ! ($currency === null || (is_string($currency) && SetProjectRegionalSettings::validCurrency($currency)))
            || ! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return $this->error('INVALID_REQUEST', 'A project label and valid Idempotency-Key are required.', 422);
        }
        if (! ($country === null || (is_string($country) && SetProjectRegionalSettings::validCountry($country)))) {
            return $this->error($countryUnsupported ? 'INVALID_COUNTRY' : 'INVALID_REQUEST', 'The optional country must be a supported two-letter ISO 3166-1 code.', 422);
        }
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('FORBIDDEN', 'A supported Owner account is required.', 403);
        }

        $settings = ['uiLocale' => $uiLocale, 'timezone' => $timezone, 'currency' => $currency, 'country' => $country];
        $result = $service->execute($user, $label, $settings, $commandId, $request->ip());
        if ($result['status'] === 'denied') {
            return $this->error('FORBIDDEN', 'Current company-scoped project creation authority is required.', 403);
        }
        if ($result['status'] === 'retry-conflict') {
            return $this->error('IDEMPOTENCY_CONFLICT', 'The Idempotency-Key was already used with different input.', 409);
        }
        $data = [
            'id' => $result['projectId'],
            'label' => $result['label'],
            'owner_company_id' => $result['ownerCompanyId'],
            'creator_customer_user_id' => $result['creatorCustomerUserId'],
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'settings_version' => 1,
            'settings' => [
                'ui_locale' => $result['settings']['uiLocale'],
                'timezone' => $result['settings']['timezone'],
                'currency' => $result['settings']['currency'],
                'country' => $result['settings']['country'],
                'source_refs' => [],
            ],
        ];

        return response()->json(['data' => $data, 'meta' => [
            'correlation_id' => (string) Str::uuid(),
            'data_as_of' => now()->toIso8601String(),
            'source_version' => 1,
        ]], $result['status'] === 'created' ? 201 : 200);
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => $message, 'retryable' => false],
            'meta' => ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1],
        ], $status);
    }
}
