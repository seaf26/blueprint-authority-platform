<?php

namespace App\Modules\Contracts\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Contracts\Services\ReadDraftContractSiteInspectionSlaConfiguration;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class ReadDraftContractSiteInspectionSlaConfigurationController extends Controller
{
    public function __invoke(Request $request, string $contractId, ReadDraftContractSiteInspectionSlaConfiguration $service): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return $this->error('UNAUTHENTICATED', 401);
        }

        $result = $service->execute($user, $contractId);

        return match ($result['status']) {
            'ready' => response()->json(['data' => $result['data'], 'meta' => $this->metadata()]),
            'not-draft' => $this->error('CONTRACT_DRAFT_REQUIRED', 422),
            default => $this->error('CONTRACT_NOT_FOUND', 404),
        };
    }

    /** @return array{data_as_of:string} */
    private function metadata(): array
    {
        return ['data_as_of' => now()->toISOString()];
    }

    private function error(string $code, int $status): JsonResponse
    {
        return response()->json([
            'error' => ['code' => $code, 'message' => 'The draft contract SLA configuration is unavailable.', 'retryable' => false],
            'meta' => $this->metadata(),
        ], $status);
    }
}
