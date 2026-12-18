<?php

namespace App\Modules\Tender\BoqSheet;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The owner's BOQ sheets for a project's tenders (spec 358 part 1). */
final class TenderBoqSheetController extends Controller
{
    public function index(Request $request, string $projectId, TenderBoqSheets $sheets): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $sheets->list($user, $projectId) : ['status' => 'inaccessible']);
    }

    public function show(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $sheets->show($user, $projectId, $sheetId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $projectId, TenderBoqSheets $sheets): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $sheet, int $version): array => $sheets->save($user, $projectId, null, $sheet, $version));
    }

    public function update(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $sheet, int $version): array => $sheets->save($user, $projectId, $sheetId, $sheet, $version));
    }

    public function issue(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $fileVersionId = $input['fileVersionId'] ?? null;
        if (! $user instanceof User || $keys !== ['fileVersionId', 'recordVersion'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 1
            || ! is_string($fileVersionId) || ! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $fileVersionId)) {
            return $this->error('VALIDATION_FAILED', 'Send fileVersionId and recordVersion.', 422);
        }

        return $this->respond($sheets->issue($user, $projectId, $sheetId, $fileVersionId, $input['recordVersion']));
    }

    public function delete(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets): JsonResponse
    {
        return $this->toggleDeleted($request, $projectId, $sheetId, $sheets, true);
    }

    public function restore(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets): JsonResponse
    {
        return $this->toggleDeleted($request, $projectId, $sheetId, $sheets, false);
    }

    private function toggleDeleted(Request $request, string $projectId, string $sheetId, TenderBoqSheets $sheets, bool $deleted): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_keys($input) !== ['recordVersion'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 1) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion.', 422);
        }

        return $this->respond($sheets->setDeleted($user, $projectId, $sheetId, $input['recordVersion'], $deleted));
    }

    /** @param  callable(User,mixed,int):array{status:string,result?:array<string,mixed>}  $action */
    private function save(Request $request, callable $action): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['recordVersion', 'sheet'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0) {
            return $this->error('VALIDATION_FAILED', 'Send sheet and recordVersion.', 422);
        }

        return $this->respond($action($user, $input['sheet'], $input['recordVersion']));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Someone changed this sheet first. Reload and try again.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values in the sheet are not allowed.', 422),
            default => $this->error('NOT_FOUND', 'Not found.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
