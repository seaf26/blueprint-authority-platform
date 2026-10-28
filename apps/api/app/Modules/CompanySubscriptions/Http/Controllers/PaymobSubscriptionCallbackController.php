<?php

namespace App\Modules\CompanySubscriptions\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\CompanySubscriptions\Services\ProcessPaymobSubscriptionCallback;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class PaymobSubscriptionCallbackController extends Controller
{
    public function __invoke(Request $request, ProcessPaymobSubscriptionCallback $process): JsonResponse
    {
        $result = $process->execute($request->all());

        return match ($result['status']) {
            'invalid-signature' => response()->json(['error' => ['code' => 'INVALID_PROVIDER_SIGNATURE']], 401),
            'invalid-payload' => response()->json(['error' => ['code' => 'INVALID_PROVIDER_PAYLOAD']], 400),
            'activated', 'duplicate' => response()->json(['data' => $result], 200),
            default => response()->json(['data' => $result], 202),
        };
    }
}
