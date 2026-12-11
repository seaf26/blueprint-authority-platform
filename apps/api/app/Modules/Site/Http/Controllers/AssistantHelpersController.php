<?php

namespace App\Modules\Site\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Site\Services\Assistant\AssistantHelpers;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Spec 356: the AI helpers this person can use, for the row on Home. Empty while the AI is switched off. */
final class AssistantHelpersController extends Controller
{
    public function show(Request $request, AssistantHelpers $helpers): JsonResponse
    {
        $user = $request->user();
        if (! $user instanceof User) {
            return response()->json(['error' => ['code' => 'FORBIDDEN', 'message' => 'Current customer authority is required.']], 403);
        }

        return response()->json(['data' => $helpers->forUser($user)]);
    }
}
