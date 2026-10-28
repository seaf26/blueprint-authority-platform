<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Modules\IdentityAccess\Services\BffAuthorizationTransactionStore;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

final class BffAuthorizationTransactionController extends Controller
{
    public function create(Request $request, BffAuthorizationTransactionStore $transactions): JsonResponse
    {
        $data = $request->validate([
            'opaque_handle' => ['required', 'string', 'min:43', 'max:128'],
            'state' => ['required', 'string', 'min:43', 'max:128'],
            'verifier' => ['required', 'string', 'min:43', 'max:128'],
        ]);

        $transactions->begin($data['opaque_handle'], $data['state'], $data['verifier']);

        return response()->json([], 201);
    }

    public function consume(Request $request, string $opaqueHandle, BffAuthorizationTransactionStore $transactions): JsonResponse
    {
        $data = $request->validate(['state' => ['required', 'string', 'min:43', 'max:128']]);
        $verifier = $transactions->consume($opaqueHandle, $data['state']);

        if ($verifier === null) {
            abort(404);
        }

        return response()->json(['verifier' => $verifier]);
    }
}
