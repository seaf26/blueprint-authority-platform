<?php

namespace App\Modules\CompanySubscriptions\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanySubscriptions\Services\ReadCompanySubscription;
use Illuminate\Database\QueryException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

final class ReadCompanySubscriptionController extends Controller
{
    public function __invoke(Request $request, ReadCompanySubscription $read): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->notFound();
        }

        try {
            $result = $read->execute($user);
        } catch (QueryException) {
            return response()->json([
                'error' => ['code' => 'SOURCE_UNAVAILABLE', 'message' => 'Company subscription source is unavailable.', 'retryable' => true],
                'meta' => $this->metadata(),
            ], 503);
        }

        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        $data = $result['data'];
        // Plan terms are a JSON object; an empty PHP array would otherwise be sent as [].
        $data['accepted_plan']['entitlements'] = (object) $data['accepted_plan']['entitlements'];

        return response()->json(['data' => $data, 'meta' => $this->metadata($data['accepted_plan']['version'])]);
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function metadata(int $sourceVersion = 1): array
    {
        return [
            'correlation_id' => (string) Str::uuid(),
            'data_as_of' => now()->toIso8601String(),
            'source_version' => max(1, $sourceVersion),
        ];
    }

    private function notFound(): JsonResponse
    {
        return response()->json([
            'error' => ['code' => 'SUBSCRIPTION_NOT_FOUND', 'message' => 'Company subscription not found.', 'retryable' => false],
            'meta' => $this->metadata(),
        ], 404);
    }
}
