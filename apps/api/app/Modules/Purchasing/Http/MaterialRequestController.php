<?php

namespace App\Modules\Purchasing\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Purchasing\Services\MaterialRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Material requests of the contractor company on one contract, and their approval (spec 364, parts 2 and 3). */
final class MaterialRequestController extends Controller
{
    use PurchasingResponses;

    private const CONTENT = ['workItemId', 'neededBy', 'place', 'note', 'overNeedReason', 'lines'];

    public function index(Request $request, string $contractId, MaterialRequests $requests): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $requests->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function libraryItems(Request $request, string $contractId, MaterialRequests $requests): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $requests->libraryItems($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function link(Request $request, string $contractId, MaterialRequests $requests): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['workItemId', 'rateItemId', 'unitsConfirmed']) && Str::isUuid($input['workItemId'])
            && ($input['rateItemId'] === null || Str::isUuid($input['rateItemId'])) && is_bool($input['unitsConfirmed']);

        return $this->run($request, $valid, fn (User $user): array => $requests->link(
            $user, $contractId, strtolower($input['workItemId']), $input['rateItemId'] === null ? null : strtolower($input['rateItemId']), $input['unitsConfirmed'],
        ));
    }

    public function store(Request $request, string $contractId, MaterialRequests $requests): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['requestId', ...self::CONTENT], ['savedOnPhoneAt']) && Str::isUuid($input['requestId']);

        return $this->run($request, $valid, fn (User $user): array => $requests->send($user, $contractId, strtolower($input['requestId']), $input));
    }

    public function update(Request $request, string $contractId, string $requestId, MaterialRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['recordVersion', ...self::CONTENT]),
            fn (User $user): array => $requests->resend($user, $contractId, $requestId, $input, $input['recordVersion']));
    }

    public function decide(Request $request, string $contractId, string $requestId, MaterialRequests $requests): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['decision', 'note', 'recordVersion']) && in_array($input['decision'], ['approve', 'send-back'], true);

        return $this->run($request, $valid, fn (User $user): array => $requests->decide(
            $user, $contractId, $requestId, $input['decision'], $input['note'], $input['recordVersion'],
        ));
    }

    public function cancel(Request $request, string $contractId, string $requestId, MaterialRequests $requests): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['note', 'recordVersion']), fn (User $user): array => $requests->cancel(
            $user, $contractId, $requestId, $input['note'], $input['recordVersion'],
        ));
    }
}
