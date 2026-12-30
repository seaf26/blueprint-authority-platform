<?php

namespace App\Modules\Purchasing\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Purchasing\Services\SupplierBook;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** A contractor company's private suppliers and buying rules (spec 364, part 1). */
final class PurchasingController extends Controller
{
    use PurchasingResponses;

    public function show(Request $request, SupplierBook $book): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $book->overview($user) : ['status' => 'inaccessible']);
    }

    public function saveRules(Request $request, SupplierBook $book): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();

        return $this->respond($user instanceof User && $this->exact($input, ['rules', 'recordVersion'])
            ? $book->saveRules($user, $input['rules'], $input['recordVersion']) : ['status' => 'invalid']);
    }

    public function storeSupplier(Request $request, SupplierBook $book): JsonResponse
    {
        return $this->saveSupplier($request, null, $book);
    }

    public function updateSupplier(Request $request, string $supplierId, SupplierBook $book): JsonResponse
    {
        return $this->saveSupplier($request, $supplierId, $book);
    }

    private function saveSupplier(Request $request, ?string $supplierId, SupplierBook $book): JsonResponse
    {
        $user = $request->user();
        $input = $request->json()->all();

        return $this->respond($user instanceof User && $this->exact($input, ['supplier', 'recordVersion'])
            ? $book->saveSupplier($user, $supplierId, $input['supplier'], $input['recordVersion']) : ['status' => 'invalid']);
    }
}
