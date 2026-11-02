<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\ReadSiteGradeDisputeContext;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class ReadSiteGradeDisputeContextController extends Controller
{
    public function __invoke(Request $request, string $inspectionRequestId, ReadSiteGradeDisputeContext $read): JsonResponse
    {
        $user = $request->user();
        $validator = Validator::make($request->query(), ['projectId' => ['required', 'uuid'], 'contractId' => ['required', 'uuid']]);
        if (! $user instanceof User || $validator->fails()) {
            return $this->notFound();
        }
        $input = $validator->validated();
        $result = $read->read($user, $input['projectId'], $input['contractId'], $inspectionRequestId);
        if ($result['status'] !== 'ready') {
            return $this->notFound();
        }

        return response()->json(['data' => $result['context'], 'meta' => ['projection_version' => 1, 'data_as_of' => now()->toISOString()]], 200, ['Cache-Control' => 'private, no-store']);
    }

    private function notFound(): JsonResponse
    {
        return response()->json(['error' => ['code' => 'INSPECTION_DISPUTE_CONTEXT_NOT_FOUND', 'message' => 'The eligible Grade C/D dispute context was not found.', 'retryable' => false]], 404, ['Cache-Control' => 'private, no-store']);
    }
}
