<?php

namespace App\Modules\Purchasing\Http;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Modules\Purchasing\Services\Deliveries;
use App\Modules\Stock\StockDeliveries;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/** What arrived on site on a purchase order (spec 383, part 7). Quantities only, for everyone. */
final class DeliveryController extends Controller
{
    use PurchasingResponses;

    private const MAX_PHOTO_KILOBYTES = 10240;

    public function index(Request $request, string $contractId, Deliveries $deliveries): JsonResponse
    {
        $user = $request->user();

        return $this->respond($user instanceof User && $request->query() === [] ? $deliveries->overview($user, $contractId) : ['status' => 'inaccessible']);
    }

    public function store(Request $request, string $contractId, Deliveries $deliveries): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['deliveryId', 'orderId', 'noteNumber', 'lines', 'savedOnSiteAt']) && Str::isUuid($input['deliveryId']) && Str::isUuid($input['orderId']);

        return $this->run($request, $valid, fn (User $user): array => $deliveries->receive($user, $contractId, strtolower($input['deliveryId']), $input));
    }

    public function attach(Request $request, string $contractId, Deliveries $deliveries): JsonResponse
    {
        $input = $request->json()->all();
        $valid = $this->exact($input, ['deliveryId', 'orderId', 'lineId', 'storeDeliveryId', 'sameUnit']) && is_bool($input['sameUnit'])
            && array_filter([$input['deliveryId'], $input['orderId'], $input['lineId'], $input['storeDeliveryId']], static fn (mixed $id): bool => ! Str::isUuid($id)) === [];

        return $this->run($request, $valid, fn (User $user): array => $deliveries->attach(
            $user, $contractId, strtolower($input['deliveryId']), strtolower($input['orderId']), strtolower($input['lineId']), strtolower($input['storeDeliveryId']), $input['sameUnit'],
        ));
    }

    public function addPhoto(Request $request, string $contractId, string $deliveryId, Deliveries $deliveries): JsonResponse
    {
        $valid = array_diff(array_keys($request->all()), ['file', 'commandId']) === [] && Validator::make(['file' => $request->file('file')], [
            'file' => ['required', 'file', 'mimetypes:'.implode(',', StockDeliveries::PHOTO_TYPES), 'max:'.self::MAX_PHOTO_KILOBYTES],
        ])->passes();

        return $this->run($request, $valid, fn (User $user): array => $deliveries->addPhoto($user, $contractId, $deliveryId, $request->file('file')));
    }

    public function photo(Request $request, string $contractId, string $deliveryId, Deliveries $deliveries): JsonResponse|StreamedResponse
    {
        $user = $request->user();
        $photo = $user instanceof User ? $deliveries->openPhoto($user, $contractId, $deliveryId) : null;
        if ($photo === null) {
            return $this->respond(['status' => 'inaccessible']);
        }
        $name = 'delivery-note.'.(['image/png' => 'png', 'image/webp' => 'webp', 'application/pdf' => 'pdf'][$photo['mediaType']] ?? 'jpg');

        return response()->streamDownload(static function () use ($photo): void {
            fpassthru($photo['stream']);
            fclose($photo['stream']);
        }, $name, ['Content-Type' => $photo['mediaType'], 'X-Content-Type-Options' => 'nosniff', 'Cache-Control' => 'private, no-store, max-age=0']);
    }

    public function askInspection(Request $request, string $contractId, string $deliveryId, string $deliveryLineId, Deliveries $deliveries): JsonResponse
    {
        return $this->run($request, $request->json()->all() === [], fn (User $user): array => $deliveries->askInspection($user, $contractId, $deliveryId, $deliveryLineId));
    }

    public function takeBack(Request $request, string $contractId, string $deliveryId, string $deliveryLineId, Deliveries $deliveries): JsonResponse
    {
        $input = $request->json()->all();

        return $this->run($request, $this->exact($input, ['reason']), fn (User $user): array => $deliveries->takeBack($user, $contractId, $deliveryId, $deliveryLineId, $input['reason']));
    }
}
