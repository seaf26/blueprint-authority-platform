<?php

namespace App\Modules\Purchasing\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Purchasing\Services\PurchaseOrders;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/** Purchase orders made from chosen offers (spec 382, part 6). */
final class PurchaseOrderController extends Controller
{
    use PurchasingResponses;

    public function index(Request $request, string $contractId, PurchaseOrders $orders): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $orders->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['orderId', 'priceRequestId']) && Str::isUuid($input['orderId']) && Str::isUuid($input['priceRequestId']);

        return $this->run($request, $valid, fn (User $user): array => $orders->create($user, $contractId, strtolower($input['orderId']), strtolower($input['priceRequestId'])));
    }

    public function revise(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['order', 'recordVersion']),
            fn (User $user): array => $orders->revise($user, $contractId, $orderId, $input['order'], $input['recordVersion']));
    }

    public function decide(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['decision', 'note', 'recordVersion']) && in_array($input['decision'], ['approve', 'send-back'], true);

        return $this->run($request, $valid, fn (User $user): array => $orders->decide($user, $contractId, $orderId, $input['decision'], $input['note'], $input['recordVersion']));
    }

    public function drop(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['recordVersion']), fn (User $user): array => $orders->drop($user, $contractId, $orderId, $input['recordVersion']));
    }

    public function send(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['how', 'recordVersion']) && in_array($input['how'], ['email', 'paper'], true);

        return $this->run($request, $valid, fn (User $user): array => $orders->send($user, $contractId, $orderId, $input['how'], $input['recordVersion']));
    }

    public function emailAgain(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['recordVersion']), fn (User $user): array => $orders->emailAgain($user, $contractId, $orderId, $input['recordVersion']));
    }

    public function close(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['note', 'recordVersion']),
            fn (User $user): array => $orders->close($user, $contractId, $orderId, $input['note'], $input['recordVersion']));
    }

    public function cancel(Request $request, string $contractId, string $orderId, PurchaseOrders $orders): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['note', 'recordVersion']),
            fn (User $user): array => $orders->cancel($user, $contractId, $orderId, $input['note'], $input['recordVersion']));
    }
}
