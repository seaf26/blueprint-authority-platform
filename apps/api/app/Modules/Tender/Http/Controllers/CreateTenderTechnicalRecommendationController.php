<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\TenderTechnicalRecommendationWorkflow;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class CreateTenderTechnicalRecommendationController extends Controller
{
    public function __invoke(Request $request, string $tenderId, TenderTechnicalRecommendationWorkflow $workflow): JsonResponse
    {
        if (array_diff(array_keys($request->all()), ['package_version', 'configuration_version', 'items']) !== []) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        $input = $request->validate([
            'package_version' => ['required', 'integer', 'min:1'],
            'configuration_version' => ['required', 'integer', 'min:1'],
            'items' => ['required', 'array', 'min:1', 'max:100'],
            'items.*.bid_id' => ['required', 'uuid'],
            'items.*.bid_version' => ['required', 'integer', 'min:1'],
            'items.*.assessment_id' => ['required', 'uuid'],
            'items.*.assessment_version' => ['required', 'integer', 'min:1'],
            'items.*.position' => ['required', 'integer', 'min:1'],
            'items.*.disposition' => ['required', 'in:preferred,alternative,clarification_required'],
            'items.*.rationale' => ['required', 'string', 'min:1', 'max:4000'],
        ]);
        if (! array_is_list($input['items'])) {
            return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
        }
        foreach ($input['items'] as $item) {
            if (array_diff(array_keys($item), ['bid_id', 'bid_version', 'assessment_id', 'assessment_version', 'position', 'disposition', 'rationale']) !== []) {
                return response()->json(['error' => ['code' => 'INVALID_REQUEST']], 422);
            }
        }
        $input['package_version'] = (int) $input['package_version'];
        $input['configuration_version'] = (int) $input['configuration_version'];
        foreach ($input['items'] as $index => $item) {
            $input['items'][$index]['bid_version'] = (int) $item['bid_version'];
            $input['items'][$index]['assessment_version'] = (int) $item['assessment_version'];
            $input['items'][$index]['position'] = (int) $item['position'];
        }
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'UNAUTHENTICATED']], 401);
        }
        if (! is_string($commandId) || ! preg_match('/^[A-Za-z0-9._:-]{3,128}$/', $commandId)) {
            return response()->json(['error' => ['code' => 'INVALID_IDEMPOTENCY_KEY']], 422);
        }
        $result = $workflow->create($user, $tenderId, $commandId, $input);

        return match ($result['status']) {
            'created' => response()->json(['data' => $result['data']], 201),
            'replayed' => response()->json(['data' => $result['data']]),
            'denied' => response()->json(['error' => ['code' => 'FORBIDDEN']], 403),
            'inaccessible' => response()->json(['error' => ['code' => 'TENDER_NOT_FOUND']], 404),
            'invalid' => response()->json(['error' => ['code' => 'INVALID_TECHNICAL_RECOMMENDATION']], 422),
            'recommendation-pending-or-approved' => response()->json(['error' => ['code' => 'RECOMMENDATION_NOT_REOPENABLE']], 409),
            'retry-conflict' => response()->json(['error' => ['code' => 'COMMAND_ID_REUSED']], 409),
            default => response()->json(['error' => ['code' => 'SOURCE_UNAVAILABLE']], 503),
        };
    }
}
