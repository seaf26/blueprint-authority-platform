<?php

namespace App\Modules\Foundation\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Foundation\Services\FoundationHealthService;
use Illuminate\Http\JsonResponse;

final class HealthController extends Controller
{
    public function __invoke(FoundationHealthService $health): JsonResponse
    {
        $status = $health->status();

        return response()->json(['data' => $status], $status['status'] === 'ok' ? 200 : 503);
    }
}
