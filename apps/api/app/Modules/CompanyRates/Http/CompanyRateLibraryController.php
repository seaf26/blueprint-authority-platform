<?php

namespace App\Modules\CompanyRates\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\CompanyRates\CompanyRateLibrary;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** A company's private rate library, price build-ups and output check (spec 346). */
final class CompanyRateLibraryController extends Controller
{
    public function items(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $library->items($user) : ['status' => 'inaccessible']);
    }

    /** Spec 359: the company's Category → Subcategory tree with item counts. */
    public function categories(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $library->categories($user) : ['status' => 'inaccessible']);
    }

    public function storeCategory(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveGroup($user, 'category', null, $value, $version), 'category');
    }

    public function updateCategory(Request $request, string $categoryId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveGroup($user, 'category', $categoryId, $value, $version), 'category');
    }

    public function storeSubcategory(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveGroup($user, 'subcategory', null, $value, $version), 'subcategory');
    }

    public function updateSubcategory(Request $request, string $subcategoryId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveGroup($user, 'subcategory', $subcategoryId, $value, $version), 'subcategory');
    }

    public function moveItems(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        $uuid = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/';
        $ids = $input['itemIds'] ?? null;
        if (! $user instanceof User || $keys !== ['itemIds', 'subcategoryId'] || ! is_array($ids) || ! array_is_list($ids)
            || $ids === [] || count($ids) > 500 || count(array_unique($ids, SORT_REGULAR)) !== count($ids)
            || array_filter($ids, fn (mixed $id): bool => ! is_string($id) || preg_match($uuid, $id) !== 1) !== []
            || ! is_string($input['subcategoryId']) || preg_match($uuid, $input['subcategoryId']) !== 1) {
            return $this->error('VALIDATION_FAILED', 'Send itemIds (1 to 500) and subcategoryId.', 422);
        }

        return $this->respond($library->moveItems($user, $ids, $input['subcategoryId']));
    }

    /** Spec 359 part 3: Excel rows the browser read; save false only checks them. */
    public function importItems(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== ['columns', 'rows', 'save'] || ! is_bool($input['save'])) {
            return $this->error('VALIDATION_FAILED', 'Send columns, rows (1 to 2000) and save.', 422);
        }

        return $this->respond($library->importItems($user, $input['columns'], $input['rows'], $input['save']));
    }

    public function storeItem(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveItem($user, null, $value, $version), 'item');
    }

    public function updateItem(Request $request, string $itemId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveItem($user, $itemId, $value, $version), 'item');
    }

    public function removeItem(Request $request, string $itemId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->removal($request, fn (User $user, int $version): array => $library->removeItem($user, $itemId, $version));
    }

    public function buildups(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $library->buildups($user) : ['status' => 'inaccessible']);
    }

    public function buildup(Request $request, string $buildupId, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $library->buildup($user, $buildupId) : ['status' => 'inaccessible']);
    }

    public function storeBuildup(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveBuildup($user, null, $value, $version), 'buildup');
    }

    public function updateBuildup(Request $request, string $buildupId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->save($request, fn (User $user, mixed $value, int $version): array => $library->saveBuildup($user, $buildupId, $value, $version), 'buildup');
    }

    public function removeBuildup(Request $request, string $buildupId, CompanyRateLibrary $library): JsonResponse
    {
        return $this->removal($request, fn (User $user, int $version): array => $library->removeBuildup($user, $buildupId, $version));
    }

    public function outputCheck(Request $request, CompanyRateLibrary $library): JsonResponse
    {
        $user = $request->user();
        $query = $request->query();
        $contractId = $query['contractId'] ?? null;
        if (! $user instanceof User || array_diff(array_keys($query), ['contractId']) !== []
            || ($contractId !== null && (! is_string($contractId) || ! preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $contractId)))) {
            return $this->respond(['status' => 'inaccessible']);
        }

        return $this->respond($library->outputCheck($user, $contractId));
    }

    /** @param  callable(User,mixed,int):array{status:string,result?:array<string,mixed>}  $action */
    private function save(Request $request, callable $action, string $key): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        $keys = array_keys($input);
        sort($keys);
        if (! $user instanceof User || $keys !== [$key, 'recordVersion'] && $keys !== ['recordVersion', $key]
            || ! is_int($input['recordVersion']) || $input['recordVersion'] < 0) {
            return $this->error('VALIDATION_FAILED', "Send {$key} and recordVersion.", 422);
        }

        return $this->respond($action($user, $input[$key], $input['recordVersion']));
    }

    /** @param  callable(User,int):array{status:string,result?:array<string,mixed>}  $action */
    private function removal(Request $request, callable $action): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();
        if (! $user instanceof User || array_keys($input) !== ['recordVersion'] || ! is_int($input['recordVersion']) || $input['recordVersion'] < 1) {
            return $this->error('VALIDATION_FAILED', 'Send recordVersion.', 422);
        }

        return $this->respond($action($user, $input['recordVersion']));
    }

    /** @param  array{status:string,result?:array<string,mixed>}  $result */
    private function respond(array $result): JsonResponse
    {
        return match ($result['status']) {
            'ready', 'saved' => response()->json(['data' => $result['result'] ?? []])->header('Cache-Control', 'private, no-store'),
            'conflict' => $this->error('VERSION_CONFLICT', 'Someone changed this first. Reload and try again.', 409),
            'duplicate' => $this->error('DUPLICATE_CODE', 'Your library already has an item with this code.', 409),
            'duplicateName' => $this->error('DUPLICATE_NAME', 'This list already has one with that name.', 409),
            'inUse' => $this->error('IN_USE', 'It still has items that are switched on. Move or switch them off first.', 409),
            'invalid' => $this->error('VALIDATION_FAILED', 'Some values are not allowed.', 422),
            'denied' => $this->error('FORBIDDEN', 'Only the company administrator, a director, a contracts manager, an estimator, a procurement manager, a project manager or a project director can change the library.', 403),
            'costsHidden' => $this->error('COSTS_HIDDEN', 'Price build-ups show company costs, which this job does not see.', 403),
            default => $this->error('NOT_FOUND', 'Not found in your company.', 404),
        };
    }

    private function error(string $code, string $message, int $status): JsonResponse
    {
        return response()->json(['error' => ['code' => $code, 'message' => $message, 'retryable' => false]], $status);
    }
}
