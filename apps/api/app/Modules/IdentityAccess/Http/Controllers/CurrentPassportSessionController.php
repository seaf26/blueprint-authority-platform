<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\CurrentPassportSessionService;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;

final class CurrentPassportSessionController extends Controller
{
    public function __invoke(Request $request, CurrentPassportSessionService $sessions): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $sessions->revoke($user)) {
            abort(401);
        }

        Auth::forgetGuards();

        return response()->noContent();
    }
}
