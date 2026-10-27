<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\Tender\Services\ListActiveTenderWorkFields;
use Illuminate\Http\JsonResponse;

final class ListActiveTenderWorkFieldsController extends Controller
{
    public function __invoke(ListActiveTenderWorkFields $workFields): JsonResponse
    {
        return response()->json(['data' => $workFields->execute(), 'meta' => ['data_as_of' => now()->toISOString()]]);
    }
}
