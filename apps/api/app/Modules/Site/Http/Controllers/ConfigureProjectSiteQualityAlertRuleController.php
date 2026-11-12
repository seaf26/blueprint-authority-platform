<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ConfigureProjectSiteQualityAlertRule;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ConfigureProjectSiteQualityAlertRuleController extends Controller
{
    public function __invoke(Request $request, string $projectId, ConfigureProjectSiteQualityAlertRule $service): JsonResponse
    {
        $user = $request->user();
        $input = $request->all();
        $labels = $input['critical_severity_labels'] ?? null;
        $threshold = $input['alert_above_count'] ?? null;
        if (! $user instanceof User) {
            return $this->error(403, 'UNSUPPORTED_PRINCIPAL');
        }
        if (array_diff(array_keys($input), ['command_id', 'expected_business_version', 'critical_severity_labels', 'alert_above_count']) !== []
            || ! array_key_exists('critical_severity_labels', $input) || ! array_key_exists('alert_above_count', $input)
            || ! is_string($input['command_id'] ?? null) || preg_match('/^[A-Za-z0-9._:-]{3,128}$/D', $input['command_id']) !== 1
            || ! is_int($input['expected_business_version'] ?? null) || $input['expected_business_version'] < 0 || $input['expected_business_version'] > 4_294_967_294
            || ! (is_null($labels) || (is_array($labels) && count($labels) > 0 && count($labels) <= 20 && count(array_filter($labels, 'is_string')) === count($labels) && array_reduce($labels, static fn (bool $valid, string $label): bool => $valid && mb_strlen(trim($label)) <= 32, true)))
            || ! (is_null($threshold) || (is_int($threshold) && $threshold >= 0 && $threshold <= 1000000))) {
            return $this->error(422, 'INVALID_REQUEST');
        }
        $result = $service->handle($user, $projectId, $input['command_id'], $input['expected_business_version'], $labels, $threshold);
        if ($result['status'] === 'inaccessible') {
            return $this->error(404, 'PROJECT_NOT_FOUND');
        }
        if ($result['status'] === 'denied') {
            return $this->error(403, 'FORBIDDEN');
        }
        if ($result['status'] === 'invalid') {
            return $this->error(422, 'INVALID_REQUEST');
        }
        if ($result['status'] === 'conflict') {
            return $this->error(409, 'VERSION_CONFLICT');
        }

        return response()->json(['data' => ['project_id' => $projectId, 'settings' => $result['settings'], 'command_id' => $result['commandId'], 'replayed' => $result['status'] === 'replayed'], 'meta' => ['correlation_id' => (string) Str::uuid()]], $result['status'] === 'replayed' ? 200 : 201, ['Cache-Control' => 'private, no-store']);
    }

    private function error(int $status, string $code): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The quality alert rule could not be processed.', 'retryable' => false]], $status, ['Cache-Control' => 'private, no-store']);
    }
}
