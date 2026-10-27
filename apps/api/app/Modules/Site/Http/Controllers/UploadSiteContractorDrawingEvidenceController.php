<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\UploadSiteContractorDrawingEvidence;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class UploadSiteContractorDrawingEvidenceController extends Controller
{
    public function __invoke(Request $request, string $contractId, string $drawingId, UploadSiteContractorDrawingEvidence $upload): JsonResponse
    {
        $user = $request->user();
        $commandId = $request->header('Idempotency-Key');
        $input = $request->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || ! is_string($commandId) || strlen($commandId) < 3 || strlen($commandId) > 128 || $keys !== ['designRevisionBusinessVersion', 'designRevisionId', 'discipline', 'file']) {
            return $this->error(422);
        }
        $validator = Validator::make($input, ['file' => ['required', 'file', 'mimetypes:application/pdf', 'max:20480'], 'designRevisionId' => ['required', 'uuid'], 'designRevisionBusinessVersion' => ['required', 'integer', 'min:1'], 'discipline' => ['required', 'in:Architectural,Structural,Mechanical,Electrical,Plumbing']]);
        if ($validator->fails()) {
            return $this->error(422);
        }
        $result = $upload->execute($user, $contractId, $drawingId, $input['designRevisionId'], (int) $input['designRevisionBusinessVersion'], $input['discipline'], $commandId, $validator->validated()['file']);

        return match ($result['status']) {
            'committed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 201),
            'replayed' => response()->json(['data' => ['file_version_id' => $result['result']['file_version_id']]], 200),
            'retry-conflict' => response()->json(['error' => ['code' => 'IDEMPOTENCY_CONFLICT']], 409),
            'invalid-file' => $this->error(422), default => response()->json(['error' => ['code' => 'DRAWING_SOURCES_NOT_FOUND']], 404),
        };
    }

    private function error(int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => 'INVALID_REQUEST']], $status);
    }
}
