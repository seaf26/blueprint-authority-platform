<?php

namespace App\Modules\IdentityAccess\Http\Controllers;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\IdentityAccess\Services\ChangeCurrentUserPassword;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Validation\Rules\Password;

final class ChangeCurrentUserPasswordController extends Controller
{
    public function __invoke(Request $request, ChangeCurrentUserPassword $passwords): Response
    {
        $data = $request->validate([
            'current_password' => ['required', 'string', 'max:256'],
            'password' => ['required', 'string', 'max:256', Password::min(12), 'confirmed', 'different:current_password'],
        ]);

        $user = $request->user();

        if (! $user instanceof User) {
            abort(401);
        }

        $passwords->execute($user, $data['current_password'], $data['password']);

        return response()->noContent();
    }
}
