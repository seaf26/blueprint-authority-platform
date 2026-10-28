<?php

namespace App\Modules\Tender\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Tender\Services\ReadTenderSetupAdministration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ListTenderSetupWorkFieldsController extends Controller
{
    public function __invoke(Request $request, ReadTenderSetupAdministration $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }
        $data = $service->workFields($user);
        if ($data === null) {
            return $this->error('FORBIDDEN', 403);
        }

        return response()->json(['data' => $data, 'meta' => ['data_as_of' => now()->toISOString()]]);
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'retryable' => false]], $status);
    }
}
