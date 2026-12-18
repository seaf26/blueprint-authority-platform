<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Spec 360 part 2: whether the signed-in person must choose a new password before using the app. */
final class PasswordStatusController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $must = $user instanceof User && (bool) $user->getAttribute('must_change_password');

        return response()->json(['data' => ['mustChange' => $must]])->header('Cache-Control', 'private, no-store');
    }
}
