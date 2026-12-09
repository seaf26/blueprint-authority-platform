<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\SiteSavedOnSiteTimes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

/** "Saved on site at" for site work that waited on a phone without signal (spec 347 phase 5). */
final class SiteSavedOnSiteController extends Controller
{
    public function store(Request $request, string $contractId, string $recordType, string $recordId, SiteSavedOnSiteTimes $times): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $validator = Validator::make(
            ['savedOnSiteAt' => $request->input('savedOnSiteAt'), 'keys' => array_keys($request->all())],
            [
                'savedOnSiteAt' => ['required', 'string', 'date_format:Y-m-d\TH:i:s.v\Z,Y-m-d\TH:i:s\Z'],
                'keys' => ['array', 'size:1'],
                'keys.0' => ['in:savedOnSiteAt'],
            ],
        );
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }

        $result = $times->record($user, $contractId, $recordType, $recordId, (string) $request->input('savedOnSiteAt'));

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['savedOnSiteAt' => $result['savedOnSiteAt'], 'arrivedAt' => $result['arrivedAt']]], 201),
            'replayed' => response()->json(['data' => ['savedOnSiteAt' => $result['savedOnSiteAt'], 'arrivedAt' => $result['arrivedAt']]]),
            'out-of-range' => $this->error('SAVED_ON_SITE_OUT_OF_RANGE', 422),
            'conflict' => $this->error('SAVED_ON_SITE_ALREADY_RECORDED', 409),
            default => $this->error('SITE_RECORD_NOT_FOUND', 404),
        };
    }

    public function index(Request $request, string $contractId, SiteSavedOnSiteTimes $times): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $ids = array_values(array_filter(explode(',', (string) $request->query('ids', '')), fn (string $id): bool => $id !== ''));
        $validator = Validator::make(
            ['recordType' => $request->query('recordType'), 'ids' => $ids],
            [
                'recordType' => ['required', 'string', 'in:'.implode(',', SiteSavedOnSiteTimes::RECORD_TYPES)],
                'ids' => ['required', 'array', 'max:'.SiteSavedOnSiteTimes::MAX_READ_IDS],
                'ids.*' => ['uuid'],
            ],
        );
        if ($validator->fails()) {
            return $this->error('VALIDATION_FAILED', 422);
        }

        $result = $times->read($user, $contractId, (string) $request->query('recordType'), $ids);
        if ($result['status'] !== 'ready') {
            return $this->error('SITE_RECORD_NOT_FOUND', 404);
        }

        return response()->json(['data' => $result['items']], 200, ['Cache-Control' => 'private, no-store']);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => 'The saved-on-site time could not be recorded or read.', 'retryable' => false], 'meta' => ['correlation_id' => (string) Str::uuid()]], $status);
    }
}
